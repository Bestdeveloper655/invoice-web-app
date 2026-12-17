"""AI extraction endpoints.

Signed-in only. Not because extraction needs an account to work, but because
without one there is nothing to meter — and an unmetered endpoint that spends
money per call is a bill waiting to happen.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, File, Form, HTTPException, UploadFile, status

from app.auth.deps import Account, SessionDep
from app.config import settings
from app.models import AiUsageLog
from app.schemas.ai import (
    AiStatus,
    ExtractResponse,
    ExtractTextRequest,
    ReminderRequest,
    ReminderResponse,
    RewriteRequest,
    RewriteResponse,
)
from app.schemas.invoice import DocumentType
from app.services import invoices as store
from app.services.ai import usage
from app.services.ai.extract import (
    SUPPORTED_UPLOAD_TYPES,
    ExtractionFailed,
    extract_invoice,
    rewrite_description,
    sniff_type,
    write_reminder,
)
from app.services.documents import language_name
from app.services.money import format_amount
from app.services.plans import ai_limit

router = APIRouter(prefix="/ai", tags=["ai"])


@router.get("/status", response_model=AiStatus)
async def ai_status(user: Account, session: SessionDep):
    """What the UI needs to decide whether to offer the feature at all."""
    return AiStatus(
        configured=bool(settings.anthropic_api_key),
        quota=ai_limit(user),
        quota_remaining=await usage.remaining(session, user),
        quota_period="month" if user.is_pro else "lifetime",
        assist_quota=usage.limit(user, "rewrite"),
        assist_remaining=await usage.remaining(session, user, "rewrite"),
        max_upload_mb=round(settings.ai_max_upload_bytes / 1_048_576, 1),
        max_text_chars=settings.ai_max_text_chars,
    )


@router.post("/extract", response_model=ExtractResponse)
async def extract_from_text(
    body: ExtractTextRequest, user: Account, session: SessionDep
):
    """Describe a job in plain words; get back a draft invoice."""
    return await _extract(session, user, feature="extract", text=body.text)


@router.post("/extract-file", response_model=ExtractResponse)
async def extract_from_file(
    user: Account,
    session: SessionDep,
    file: Annotated[UploadFile, File()],
    text: Annotated[str, Form(max_length=settings.ai_max_text_chars)] = "",
):
    """Upload a photo or PDF; get back a draft invoice.

    `text` is optional context alongside the file ("the client is Malik
    Traders", "ignore the second page") — often the difference between a
    usable draft and a near miss.
    """
    _require_configured()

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
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=f"That file is over {settings.ai_max_upload_bytes // 1_048_576} MB.",
        )
    if not data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="That file is empty."
        )
    # The browser's label is only a claim. Check the bytes before paying to
    # have the AI reject them.
    if sniff_type(data) != media_type:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="That file is damaged or isn't really a PDF or image.",
        )

    return await _extract(
        session,
        user,
        feature="extract_file",
        text=text.strip() or None,
        upload=(data, media_type),
    )


@router.post("/rewrite", response_model=RewriteResponse)
async def rewrite(body: RewriteRequest, user: Account, session: SessionDep):
    """Turn "fixed sink" into something that reads well on an invoice."""
    _require_configured()
    entry = await usage.claim(session, user, feature="rewrite")
    try:
        text, cost = await rewrite_description(body.text)
    except Exception as exc:
        raise await _record_failure(session, entry, exc) from exc
    await usage.settle(
        session,
        entry,
        input_tokens=cost.input_tokens,
        output_tokens=cost.output_tokens,
    )
    return RewriteResponse(
        text=text, quota_remaining=await usage.remaining(session, user, "rewrite")
    )


@router.post("/reminder", response_model=ReminderResponse)
async def reminder(body: ReminderRequest, user: Account, session: SessionDep):
    """Draft a payment reminder for the user to edit and send themselves.

    Never sent from here: what an AI wrote to a customer about money should be
    read by a person first.
    """
    _require_configured()
    row = await store.load(session, user, body.invoice_id)
    if row is None or row.type != DocumentType.INVOICE:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That invoice was not found.")
    owed = row.total_minor - row.amount_paid_minor
    if row.status == "paid" or owed <= 0:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, "This invoice has nothing left to pay."
        )
    days = (datetime.now(UTC).date() - row.due_date).days if row.due_date else None
    facts = {
        "tone": body.tone,
        "language": language_name(row.language),
        "invoice_number": row.number,
        "amount_due": f"{row.currency} {format_amount(owed, row.currency)}",
        "due_date": row.due_date.isoformat() if row.due_date else "not stated",
        "timing": "no due date"
        if days is None
        else f"{days} days overdue"
        if days > 0
        else f"due in {-days} days",
        "customer_name": row.client_snapshot.get("name", ""),
        "sender_name": row.sender.get("name", ""),
    }
    entry = await usage.claim(session, user, feature="reminder")
    try:
        (subject, text), cost = await write_reminder(facts)
    except Exception as exc:
        raise await _record_failure(session, entry, exc) from exc
    await usage.settle(
        session,
        entry,
        input_tokens=cost.input_tokens,
        output_tokens=cost.output_tokens,
    )
    return ReminderResponse(
        subject=subject,
        body=text,
        quota_remaining=await usage.remaining(session, user, "reminder"),
    )


def _require_configured() -> None:
    if not settings.anthropic_api_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AI features are not configured on this server.",
        )


async def _extract(
    session: SessionDep,
    user: Account,
    *,
    feature: str,
    text: str | None = None,
    upload: tuple[bytes, str] | None = None,
) -> ExtractResponse:
    _require_configured()
    entry = await usage.claim(session, user, feature=feature)
    try:
        result = await extract_invoice(text=text, upload=upload)
    except Exception as exc:
        raise await _record_failure(session, entry, exc) from exc
    await usage.settle(
        session,
        entry,
        input_tokens=result.input_tokens,
        output_tokens=result.output_tokens,
    )
    return ExtractResponse(
        invoice=result.invoice,
        confidence=result.confidence,
        warnings=result.warnings,
        days_to_pay=result.days_to_pay,
        quota_remaining=await usage.remaining(session, user),
    )


async def _record_failure(
    session: SessionDep, entry: AiUsageLog, exc: Exception
) -> Exception:
    """Settle the claim for a call that failed, and return what to raise."""
    failed = exc if isinstance(exc, ExtractionFailed) else None
    await usage.settle(
        session,
        entry,
        input_tokens=failed.input_tokens if failed else 0,
        output_tokens=failed.output_tokens if failed else 0,
        error=str(exc) or type(exc).__name__,
    )
    if failed is None:
        return exc
    return HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc))
