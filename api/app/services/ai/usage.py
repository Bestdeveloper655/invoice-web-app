"""The AI spend ledger and the free-tier quota.

Two rules run through this file:

1. **Every call is recorded, including the ones that fail.** A refused or
   errored request still consumes input tokens, and an unrecorded cost is one
   you cannot explain when the bill arrives.
2. **The quota counts attempts, not successes.** Counting only successes lets a
   malformed upload be retried without limit, which is exactly the loop that
   runs up a bill.
"""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models import AiUsageLog, User
from app.services.ai.pricing import cost_usd


def month_start(now: datetime | None = None) -> datetime:
    """First instant of the current calendar month, UTC.

    A calendar month rather than a rolling 30 days: a user can predict when
    their quota resets, and "resets on the 1st" needs no explaining.
    """
    now = now or datetime.now(UTC)
    return now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)


async def used_this_month(session: AsyncSession, user: User) -> int:
    count = await session.scalar(
        select(func.count())
        .select_from(AiUsageLog)
        .where(
            AiUsageLog.user_id == user.id,
            AiUsageLog.created_at >= month_start(),
        )
    )
    return count or 0


async def remaining_this_month(session: AsyncSession, user: User) -> int:
    used = await used_this_month(session, user)
    return max(0, settings.ai_monthly_quota - used)


async def record(
    session: AsyncSession,
    *,
    user: User | None,
    feature: str,
    input_tokens: int = 0,
    output_tokens: int = 0,
    succeeded: bool = True,
    error: str | None = None,
) -> AiUsageLog:
    """Write one ledger row. Priced at the rate for the model that ran."""
    entry = AiUsageLog(
        user_id=user.id if user else None,
        feature=feature,
        model=settings.ai_model,
        input_tokens=input_tokens,
        output_tokens=output_tokens,
        cost_usd=cost_usd(
            model=settings.ai_model,
            input_tokens=input_tokens,
            output_tokens=output_tokens,
        ),
        succeeded=succeeded,
        # Truncated: a stack trace in this column is noise, and the full detail
        # is in the application log with more context than fits here.
        error=(error or None) if error is None else error[:500],
    )
    session.add(entry)

    if user is not None:
        user.ai_quota_used = (user.ai_quota_used or 0) + 1

    return entry
