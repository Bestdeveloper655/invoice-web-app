"""Request-scoped authentication dependencies.

`current_user` is the gate every user-scoped route goes through. Anything that
reads or writes a user's data must depend on it and filter by `user.id` —
fetching a row by its own id alone is how one tenant ends up reading another's
invoices.
"""

from __future__ import annotations

from typing import Annotated

from fastapi import Cookie, Depends, Header, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.security import decode_access_token
from app.config import settings
from app.db import get_session
from app.models import User

SessionDep = Annotated[AsyncSession, Depends(get_session)]


def _token_from(cookie: str | None, authorization: str | None) -> str | None:
    """Cookie first (browser), then Bearer header (API clients, future SDK)."""
    if cookie:
        return cookie
    if authorization and authorization.lower().startswith("bearer "):
        return authorization[7:].strip() or None
    return None


async def optional_user(
    session: SessionDep,
    invoice_session: Annotated[str | None, Cookie(alias=settings.cookie_name)] = None,
    authorization: Annotated[str | None, Header()] = None,
) -> User | None:
    """The signed-in user, or None. For routes guests may also use."""
    token = _token_from(invoice_session, authorization)
    if not token:
        return None
    user_id = decode_access_token(token)
    if user_id is None:
        return None
    return await session.get(User, user_id)


async def current_user(
    user: Annotated[User | None, Depends(optional_user)],
) -> User:
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


async def current_admin(
    user: Annotated[User, Depends(current_user)],
) -> User:
    """Admin gate. Enforced here, server-side — never by hiding a nav link."""
    if not user.is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Admin access required"
        )
    return user


CurrentUser = Annotated[User, Depends(current_user)]
OptionalUser = Annotated[User | None, Depends(optional_user)]
CurrentAdmin = Annotated[User, Depends(current_admin)]
