"""The session cookie."""

from fastapi import Response

from app.auth.security import create_access_token
from app.config import settings
from app.models import User


def set_session_cookie(response: Response, user: User) -> None:
    """Issue the JWT as an httpOnly cookie.

    httpOnly keeps the token out of reach of any injected script, which
    localStorage cannot do. SameSite=lax still allows the cross-port calls from
    the Next.js dev server, since cookies are scoped by host, not port.
    """
    response.set_cookie(
        key=settings.cookie_name,
        value=create_access_token(user.id),
        httponly=True,
        samesite="lax",
        secure=settings.use_secure_cookies,
        domain=settings.cookie_domain,
        max_age=settings.access_token_ttl_hours * 3600,
        path="/",
    )


def clear_session_cookie(response: Response) -> None:
    response.delete_cookie(
        key=settings.cookie_name,
        path="/",
        domain=settings.cookie_domain,
        httponly=True,
        samesite="lax",
        secure=settings.use_secure_cookies,
    )
