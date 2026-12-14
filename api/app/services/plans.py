"""What each plan is allowed to do.

Every gate in the API goes through here, and the web app only mirrors the
answers. Hiding a button is not a gate.
"""

from __future__ import annotations

from fastapi import HTTPException, status

from app.config import settings
from app.models import User
from app.schemas.invoice import Style


def require_pro(user: User, feature: str) -> None:
    if not user.is_pro:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"{feature} is a Pro feature.",
        )


def allowed_style(user: User | None, style: Style) -> Style:
    """The requested look on Pro, the standard one otherwise.

    Falls back rather than refusing, so someone whose Pro lapses can still
    download the invoices they styled while they had it.
    """
    return style if user is not None and user.is_pro else Style()


def is_branded(user: User | None) -> bool:
    """Whether the 'Made with' line is printed."""
    return user is None or not user.is_pro


def email_limit(user: User) -> int:
    return (
        settings.pro_emails_per_month
        if user.is_pro
        else settings.free_emails_per_month
    )


def ai_limit(user: User) -> int:
    return (
        settings.ai_pro_monthly_quota if user.is_pro else settings.ai_free_lifetime_quota
    )
