"""The public API, and the keys that open it. Pro only."""

from __future__ import annotations

import hashlib
import secrets
import uuid
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field
from sqlalchemy import func, select

from app.auth.deps import CurrentUser, SessionDep
from app.auth.rate_limit import MemoryLimiter
from app.config import settings
from app.models import ApiKey, User
from app.pdf.renderer import render_pdf
from app.routers.pdf import pdf_response
from app.schemas.invoice import RenderRequest
from app.services.plans import require_pro

_PREFIX = "inv_"
_MAX_KEYS = 10
_limiter = MemoryLimiter()
_bearer = HTTPBearer(auto_error=False)

keys = APIRouter(prefix="/api-keys", tags=["api keys"])
router = APIRouter(prefix="/v1", tags=["public api"])


class KeyIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)


class KeyOut(BaseModel):
    id: uuid.UUID
    name: str
    prefix: str
    last_used_at: datetime | None
    created_at: datetime

    model_config = {"from_attributes": True}


class NewKey(KeyOut):
    # Shown once. Only its hash is kept.
    key: str


def _hash(key: str) -> str:
    # A plain hash is enough: the key is 256 random bits, so unlike a password
    # there is nothing to guess.
    return hashlib.sha256(key.encode()).hexdigest()


async def _key_owner(user: CurrentUser) -> User:
    if user.team_owner_id is not None:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN, "Only the account owner can manage API keys."
        )
    return user


KeyOwner = Annotated[User, Depends(_key_owner)]


@keys.get("", response_model=list[KeyOut])
async def list_keys(user: KeyOwner, session: SessionDep):
    return (
        await session.scalars(
            select(ApiKey).where(ApiKey.user_id == user.id).order_by(ApiKey.created_at)
        )
    ).all()


@keys.post("", response_model=NewKey, status_code=status.HTTP_201_CREATED)
async def create_key(body: KeyIn, user: KeyOwner, session: SessionDep):
    require_pro(user, "The API")
    count = await session.scalar(
        select(func.count()).select_from(ApiKey).where(ApiKey.user_id == user.id)
    )
    if (count or 0) >= _MAX_KEYS:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"You can have up to {_MAX_KEYS} keys. Delete one you no longer use.",
        )
    key = _PREFIX + secrets.token_urlsafe(32)
    row = ApiKey(
        user_id=user.id, name=body.name.strip(), prefix=key[:10], key_hash=_hash(key)
    )
    session.add(row)
    await session.flush()
    await session.refresh(row)
    return NewKey(**KeyOut.model_validate(row).model_dump(), key=key)


@keys.delete("/{key_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_key(key_id: uuid.UUID, user: KeyOwner, session: SessionDep):
    row = await session.get(ApiKey, key_id)
    if row is None or row.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That key was not found.")
    await session.delete(row)


async def _caller(
    session: SessionDep,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> User:
    """The account behind an API key. Sign-in cookies don't work here, so a
    web page can't spend someone's API allowance by being visited."""
    key = credentials.credentials if credentials else ""
    row = await session.scalar(select(ApiKey).where(ApiKey.key_hash == _hash(key)))
    user = await session.get(User, row.user_id) if row else None
    if row is None or user is None:
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED,
            "Missing or unknown API key. Send it as: Authorization: Bearer inv_...",
            headers={"WWW-Authenticate": "Bearer"},
        )
    require_pro(user, "The API")
    _limiter.check(str(user.id), settings.api_max_per_minute)

    # Good enough to spot an unused key, without a write on every call.
    now = datetime.now(UTC)
    if row.last_used_at is None or row.last_used_at < now - timedelta(hours=1):
        row.last_used_at = now
    return user


@router.post(
    "/pdf",
    response_class=Response,
    responses={200: {"content": {"application/pdf": {}}}},
)
async def create_pdf(
    body: RenderRequest, request: Request, user: Annotated[User, Depends(_caller)]
) -> Response:
    """Turn invoice JSON into a PDF. Nothing is saved.

    Amounts are whole numbers in the currency's smallest unit, so 150.00 USD is
    15000. Totals are worked out here and can't be supplied.
    """
    pdf = await render_pdf(
        request.app.state.browser,
        body.invoice,
        body.page_size,
        style=body.style,
        branded=False,
    )
    return pdf_response(pdf, body.invoice.number)
