"""Deleting rows that only mattered for a while.

Sign-in attempts, rate-limit records, used reset links and old invites pile up
otherwise. The server does this once a day by itself; `python -m app.cli purge`
does the same by hand.
"""

from __future__ import annotations

import asyncio
import logging
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete

from app.config import settings
from app.db import session_factory
from app.models import Event, LoginAttempt, PasswordResetToken, RateEvent, TeamInvite

logger = logging.getLogger(__name__)

# How long each kind of row is kept. Long enough for every limit that reads it.
KEEP = (
    (LoginAttempt, timedelta(days=1)),
    (RateEvent, timedelta(days=1)),
    (PasswordResetToken, timedelta(days=7)),
    (TeamInvite, timedelta(days=30)),
    (Event, timedelta(days=400)),
)


async def purge_old_rows() -> int:
    """Delete what has outlived its use. Returns how many rows went."""
    now = datetime.now(UTC)
    removed = 0
    async with session_factory()() as session:
        for model, age in KEEP:
            result = await session.execute(delete(model).where(model.created_at < now - age))
            removed += result.rowcount
        await session.commit()
    return removed


async def run_daily() -> None:
    """Clean up now, then every `cleanup_every_hours`, for as long as the server is up."""
    while True:
        try:
            removed = await purge_old_rows()
            if removed:
                logger.info("Removed %d old rows", removed)
        except Exception:
            logger.exception("Cleaning up old rows failed")
        await asyncio.sleep(settings.cleanup_every_hours * 3600)
