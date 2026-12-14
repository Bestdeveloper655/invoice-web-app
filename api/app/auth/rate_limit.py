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

import time
from collections import deque
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, Request, status
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models import LoginAttempt, RateEvent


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


async def enforce_rate(
    session: AsyncSession, *, key: str, limit: int, window: timedelta
) -> None:
    """Count one event against `key`, or raise 429 if the window is full.

    For routes where every request counts, not just failures. The advisory lock
    makes check-then-insert atomic per key; without it a burst of parallel
    requests all read the same count and all get through.

    Commits, so the event is counted even if the rest of the request fails.
    """
    await session.execute(select(func.pg_advisory_xact_lock(func.hashtext(key))))
    cutoff = datetime.now(UTC) - window
    await session.execute(
        delete(RateEvent).where(RateEvent.key == key, RateEvent.created_at < cutoff)
    )
    seen = await session.scalar(
        select(func.count()).select_from(RateEvent).where(RateEvent.key == key)
    )
    if (seen or 0) >= limit:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many attempts. Wait a while and try again.",
            headers={"Retry-After": str(int(window.total_seconds()))},
        )
    session.add(RateEvent(key=key))
    await session.commit()


class MemoryLimiter:
    """Sliding-window limit held in process memory.

    For PDF rendering, which has to work for guests even when there is no
    database. Each worker counts separately, so the real ceiling is the limit
    times the worker count. That is fine here: this protects the CPU, it does
    not guard credentials.
    """

    def __init__(self, window_seconds: float = 60.0) -> None:
        self._window = window_seconds
        self._hits: dict[str, deque[float]] = {}

    def check(self, key: str, limit: int) -> None:
        now = time.monotonic()
        # Drop idle addresses now and then so the table can't grow forever.
        if len(self._hits) > 10_000:
            self._hits = {
                k: v for k, v in self._hits.items() if v and v[-1] > now - self._window
            }
        hits = self._hits.setdefault(key, deque())
        while hits and hits[0] <= now - self._window:
            hits.popleft()
        if len(hits) >= limit:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests. Wait a minute and try again.",
                headers={"Retry-After": str(int(self._window))},
            )
        hits.append(now)
