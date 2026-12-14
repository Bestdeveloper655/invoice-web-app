"""Sign in with Google (OAuth 2.0 authorization code flow)."""

from __future__ import annotations

import logging
import secrets
from datetime import UTC, datetime
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, BackgroundTasks, HTTPException, Request, status
from fastapi.responses import RedirectResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.deps import SessionDep
from app.auth.session import set_session_cookie
from app.config import settings
from app.models import User
from app.services.events import EventName, track

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/auth/google", tags=["auth"])

_AUTHORIZE = "https://accounts.google.com/o/oauth2/v2/auth"
_TOKEN = "https://oauth2.googleapis.com/token"
_USERINFO = "https://openidconnect.googleapis.com/v1/userinfo"
_STATE_COOKIE = "google_oauth_state"


def _redirect_uri() -> str:
    # Through the web app's /api proxy, so the session cookie lands on the
    # app's own hostname.
    return f"{settings.app_base_url.rstrip('/')}/api/auth/google/callback"


def _to_app(path: str) -> RedirectResponse:
    response = RedirectResponse(
        f"{settings.app_base_url.rstrip('/')}{path}", status.HTTP_303_SEE_OTHER
    )
    response.delete_cookie(_STATE_COOKIE, path="/")
    return response


@router.get("/start")
async def start() -> RedirectResponse:
    if not settings.google_configured:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, "Google sign-in is not set up."
        )
    state = secrets.token_urlsafe(32)
    query = urlencode(
        {
            "client_id": settings.google_client_id,
            "redirect_uri": _redirect_uri(),
            "response_type": "code",
            "scope": "openid email profile",
            "state": state,
            "prompt": "select_account",
        }
    )
    response = RedirectResponse(f"{_AUTHORIZE}?{query}", status.HTTP_303_SEE_OTHER)
    # Ties the callback to the browser that started. Without it an attacker
    # could sign a victim in to the attacker's own account.
    response.set_cookie(
        _STATE_COOKIE,
        state,
        max_age=600,
        httponly=True,
        samesite="lax",
        secure=settings.use_secure_cookies,
        path="/",
    )
    return response


@router.get("/callback")
async def callback(
    request: Request,
    session: SessionDep,
    background: BackgroundTasks,
    code: str = "",
    state: str = "",
) -> RedirectResponse:
    expected = request.cookies.get(_STATE_COOKIE, "")
    if not (code and state and secrets.compare_digest(state, expected)):
        # Also where Google sends someone who pressed Cancel.
        return _to_app("/login?google=failed")
    try:
        profile = await _fetch_profile(code)
    except (httpx.HTTPError, KeyError, ValueError):
        logger.exception("Google sign-in failed")
        return _to_app("/login?google=failed")

    email = str(profile.get("email") or "").lower()
    if not email or profile.get("email_verified") is not True:
        # Accounts are matched by address, so an unproven one would let
        # somebody claim another person's account.
        return _to_app("/login?google=unverified")

    user, created = await _find_or_create(
        session, email, str(profile.get("name") or "")
    )
    # `welcome` tells the editor to save the draft made before signing up.
    response = _to_app("/?welcome=1" if created else "/")
    set_session_cookie(response, user)
    if created:
        background.add_task(track, EventName.SIGNUP, user.id)
    return response


async def _fetch_profile(code: str) -> dict:
    async with httpx.AsyncClient(timeout=10) as client:
        token = await client.post(
            _TOKEN,
            data={
                "code": code,
                "client_id": settings.google_client_id,
                "client_secret": settings.google_client_secret,
                "redirect_uri": _redirect_uri(),
                "grant_type": "authorization_code",
            },
        )
        token.raise_for_status()
        profile = await client.get(
            _USERINFO,
            headers={"Authorization": f"Bearer {token.json()['access_token']}"},
        )
        profile.raise_for_status()
        return profile.json()


async def _find_or_create(
    session: AsyncSession, email: str, name: str
) -> tuple[User, bool]:
    user = await session.scalar(select(User).where(User.email == email))
    created = user is None
    if user is None:
        user = User(email=email, name=name[:200], auth_provider="google")
        session.add(user)
    elif user.auth_provider != "google":
        # First Google sign-in on an account made with a password. We never
        # checked that whoever set that password owns the inbox, and Google
        # just proved this person does. Drop the password and end its sessions,
        # or someone who registered the address first would keep a way in. The
        # owner can set a new one through "forgot password".
        user.auth_provider = "google"
        user.password_hash = None
        user.password_changed_at = datetime.now(UTC)
    await session.flush()
    return user, created
