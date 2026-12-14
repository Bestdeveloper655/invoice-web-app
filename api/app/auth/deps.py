"""Request-scoped authentication dependencies.

`current_user` is the gate every user-scoped route goes through. Anything that
reads or writes a user's data must depend on it and filter by `user.id` —
fetching a row by its own id alone is how one tenant ends up reading another's
invoices.
"""

from __future__ import annotations

from datetime import timedelta
from typing import Annotated

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.security import decode_access_token
from app.config import settings
from app.db import get_session
from app.models import User
from app.services.teams import account_for

# `function` scope commits before the response is sent. The default commits
# after it, so a client could be told "saved" and then not find the row, or be
# told "saved" when the commit went on to fail.
SessionDep = Annotated[AsyncSession, Depends(get_session, scope="function")]


def _token_from(cookie: str | None, authorization: str | None) -> str | None:
    """Cookie first (browser), then Bearer header (API clients, future SDK)."""
    if cookie:
        return cookie
    if authorization and authorization.lower().startswith("bearer "):
        return authorization[7:].strip() or None
    return None


def token_from_request(request: Request) -> str | None:
    return _token_from(
        request.cookies.get(settings.cookie_name), request.headers.get("authorization")
    )


async def resolve_user(session: AsyncSession, token: str) -> User | None:
    """The user a session token belongs to, or None if it is no longer good."""
    claims = decode_access_token(token)
    if claims is None:
        return None
    user = await session.get(User, claims.user_id)
    if user is None:
        return None

    # Reject anything issued before the password last changed. Without this a
    # reset locks nobody out: whoever prompted the reset keeps their session
    # until the token expires on its own.
    #
    # The second of slack absorbs the truncation between the JWT's whole-second
    # `iat` and the microsecond timestamp in Postgres, which would otherwise
    # log a user out of the very session they just reset into.
    changed_at = user.password_changed_at
    if changed_at is not None and claims.issued_at < changed_at - timedelta(seconds=1):
        return None
    return user


async def optional_user(request: Request, session: SessionDep) -> User | None:
    """The signed-in user, or None. For routes guests may also use."""
    token = token_from_request(request)
    return await resolve_user(session, token) if token else None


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


async def current_account(
    user: Annotated[User, Depends(current_user)], session: SessionDep
) -> User:
    return await account_for(session, user)


CurrentUser = Annotated[User, Depends(current_user)]
# The account being worked in: the team owner's for a team member, otherwise the
# user's own. Use this for invoices, clients and limits, and `CurrentUser` for
# what belongs to the person, such as their password.
Account = Annotated[User, Depends(current_account)]
OptionalUser = Annotated[User | None, Depends(optional_user)]
CurrentAdmin = Annotated[User, Depends(current_admin)]
