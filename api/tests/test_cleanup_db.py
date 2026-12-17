"""The daily clean-up of rows that only mattered for a while."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select

from app import db
from app.models import LoginAttempt, RateEvent
from app.services.cleanup import purge_old_rows


async def test_only_rows_past_their_keep_are_deleted(database):
    now = datetime.now(UTC)
    async with db.session_factory()() as session:
        session.add_all(
            [
                LoginAttempt(
                    email="a@example.com", ip="1.2.3.4", created_at=now - timedelta(days=2)
                ),
                LoginAttempt(
                    email="a@example.com", ip="1.2.3.4", created_at=now - timedelta(hours=1)
                ),
                RateEvent(key="signup:1.2.3.4", created_at=now - timedelta(days=3)),
            ]
        )
        await session.commit()

    assert await purge_old_rows() == 2

    async with db.session_factory()() as session:
        assert await session.scalar(select(func.count()).select_from(LoginAttempt)) == 1
        assert await session.scalar(select(func.count()).select_from(RateEvent)) == 0
