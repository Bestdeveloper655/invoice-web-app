"""Brute-force limits for the credential routes.

Counts recent failures over a rolling window and refuses once either ceiling
is reached. Two ceilings, because they stop different attacks:

* **per email** — guessing many passwords against one account.
* **per IP** — spraying one common password across many accounts, which never
  trips a per-account counter because no single account sees more than one or
  two attempts.

Deliberately *not* a hard account lockout. Locking an account on failed
attempts hands anyone a way to lock a user out on purpose just by failing to
sign in as them; a rolling window that clears on its own, and immediately on a
correct password, denies that while still making guessing hopeless.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, Request, status
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models import LoginAttempt


def client_ip(request: Request) -> str:
    """The caller's address, honouring X-Forwarded-For only as far as
    configured.

    Counted from the right: the rightmost entry is added by the proxy nearest
    the app and is the only one it can vouch for. Everything further left was
    supplied by whoever came before and can be invented outright, so trusting
    the leftmost entry — the common mistake — lets a client hand itself a fresh
    identity per request and walk straight past the limiter.
    """
    hops = settings.trusted_proxy_hops
    if hops > 0:
        forwarded = request.headers.get("x-forwarded-for", "")
        chain = [part.strip() for part in forwarded.split(",") if part.strip()]
        if len(chain) >= hops:
            return chain[-hops][:45]

    return (request.client.host if request.client else "unknown")[:45]


async def enforce_login_limit(session: AsyncSession, *, email: str, ip: str) -> None:
    """Raise 429 if this email or address has failed too often lately."""
    since = datetime.now(UTC) - timedelta(minutes=settings.login_window_minutes)

    for column, value, ceiling in (
        (LoginAttempt.email, email, settings.login_max_per_email),
        (LoginAttempt.ip, ip, settings.login_max_per_ip),
    ):
        failures = await session.scalar(
            select(func.count())
            .select_from(LoginAttempt)
            .where(
                column == value,
                LoginAttempt.succeeded.is_(False),
                LoginAttempt.created_at > since,
            )
        )
        if (failures or 0) >= ceiling:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                # One message for both ceilings. Saying which one was hit would
                # tell an attacker whether the address is worth more attempts.
                detail="Too many attempts. Wait a few minutes and try again.",
                headers={"Retry-After": str(settings.login_window_minutes * 60)},
            )


async def record_attempt(
    session: AsyncSession, *, email: str, ip: str, succeeded: bool
) -> None:
    """Log the outcome, and drop rows that have aged out of the window.

    Pruning here keeps the table bounded without a scheduled job: every write
    clears what the next read would ignore anyway. It is scoped to this email
    and address so the statement stays indexed rather than scanning the table.
    """
    session.add(LoginAttempt(email=email, ip=ip, succeeded=succeeded))

    cutoff = datetime.now(UTC) - timedelta(minutes=settings.login_window_minutes)
    await session.execute(
        delete(LoginAttempt).where(
            LoginAttempt.created_at < cutoff,
            (LoginAttempt.email == email) | (LoginAttempt.ip == ip),
        )
    )


async def clear_failures(session: AsyncSession, *, email: str) -> None:
    """Wipe an address's failures after it signs in successfully.

    Without this a user who mistypes up to the ceiling and then remembers their
    password stays throttled for the rest of the window, having just proved
    they are not the attacker.
    """
    await session.execute(
        delete(LoginAttempt).where(
            LoginAttempt.email == email, LoginAttempt.succeeded.is_(False)
        )
    )
