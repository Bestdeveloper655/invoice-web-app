"""AI extraction endpoints.

Signed-in only. Not because extraction needs an account to work, but because
without one there is nothing to meter — and an unmetered endpoint that spends
money per call is a bill waiting to happen.
"""

from __future__ import annotations

import logging
from typing import Annotated

from fastapi import APIRouter, File, Form, HTTPException, UploadFile, status

from app.auth.deps import CurrentUser, SessionDep
from app.config import settings
from app.schemas.ai import AiStatus, ExtractResponse, ExtractTextRequest
from app.services.ai import usage
from app.services.ai.extract import (
    SUPPORTED_UPLOAD_TYPES,
    AiNotConfigured,
    ExtractionFailed,
    ExtractionResult,
    extract_invoice,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/ai", tags=["ai"])


@router.get("/status", response_model=AiStatus)
async def ai_status(user: CurrentUser, session: SessionDep):
    """What the UI needs to decide whether to offer the feature at all."""
    return AiStatus(
        configured=bool(settings.anthropic_api_key),
        model=settings.ai_model,
        monthly_quota=settings.ai_monthly_quota,
        quota_remaining=await usage.remaining_this_month(session, user),
        max_upload_mb=round(settings.ai_max_upload_bytes / 1_048_576, 1),
    )


@router.post("/extract", response_model=ExtractResponse)
async def extract_from_text(
    body: ExtractTextRequest, user: CurrentUser, session: SessionDep
):
    """Describe a job in plain words; get back a draft invoice."""
    await _check_quota(session, user)
    return await _run(session, user, feature="extract", text=body.text)


@router.post("/extract-file", response_model=ExtractResponse)
async def extract_from_file(
    user: CurrentUser,
    session: SessionDep,
    file: Annotated[UploadFile, File()],
    text: Annotated[str, Form()] = "",
):
    """Upload a photo or PDF; get back a draft invoice.

    `text` is optional context alongside the file ("the client is Malik
    Traders", "ignore the second page") — often the difference between a
    usable draft and a near miss.
    """
    await _check_quota(session, user)

    media_type = (file.content_type or "").split(";")[0].strip().lower()
    if media_type not in SUPPORTED_UPLOAD_TYPES:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Upload a PDF or an image (JPEG, PNG, GIF, or WebP).",
        )

    # Read with one byte of headroom so an oversized file is detected here
    # rather than after it has been base64'd and sent.
    data = await file.read(settings.ai_max_upload_bytes + 1)
    if len(data) > settings.ai_max_upload_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"That file is over {settings.ai_max_upload_bytes // 1_048_576} MB.",
        )
    if not data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="That file is empty."
        )

    return await _run(
        session,
        user,
        feature="extract_file",
        text=text.strip() or None,
        upload=(data, media_type),
    )


async def _check_quota(session: SessionDep, user: CurrentUser) -> None:
    if not settings.anthropic_api_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AI features are not configured on this server.",
        )
    if await usage.remaining_this_month(session, user) <= 0:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                f"You've used all {settings.ai_monthly_quota} AI extractions "
                "this month. Your quota resets on the 1st."
            ),
        )


async def _run(
    session: SessionDep,
    user: CurrentUser,
    *,
    feature: str,
    text: str | None = None,
    upload: tuple[bytes, str] | None = None,
) -> ExtractResponse:
    """Call the model, and record the attempt either way."""
    try:
        result: ExtractionResult = await extract_invoice(text=text, upload=upload)
    except AiNotConfigured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AI features are not configured on this server.",
        ) from None
    except ExtractionFailed as exc:
        # Bill the attempt. A failed call still consumed input tokens, and the
        # quota exists to bound retries as much as successes.
        await usage.record(
            session, user=user, feature=feature, succeeded=False, error=str(exc)
        )
        await session.commit()
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)
        ) from exc

    await usage.record(
        session,
        user=user,
        feature=feature,
        input_tokens=result.input_tokens,
        output_tokens=result.output_tokens,
    )
    await session.flush()

    return ExtractResponse(
        invoice=result.invoice,
        confidence=result.confidence,
        warnings=result.warnings,
        quota_remaining=await usage.remaining_this_month(session, user),
    )
