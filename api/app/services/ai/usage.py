"""The AI spend ledger and the per-plan quota.

Three rules run through this file:

1. **Every call is recorded, including the ones that fail.** A refused or
   malformed response still costs tokens, and an unrecorded cost is one you
   cannot explain when the bill arrives.
2. **The quota is claimed before the call, not after it.** Checking first and
   counting later lets ten requests sent together all pass the same check.
3. **The quota counts calls that cost something.** When the AI service was down
   or our own key was rejected, nothing was spent, and a free user with three
   uses should not lose one to our outage. The per-minute limit counts those
   too, so retrying a failure is still bounded.

Free accounts have two allowances: a few readings of an invoice (from text,
voice, a photo or a PDF) for the life of the account, which is the taster the
spec describes, and a monthly allowance for the small helpers ("Improve" and
reminder drafts), so tidying a line never uses up the taster. Pro has one
monthly allowance for everything.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy import and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models import AiUsageLog, User
from app.services.ai.pricing import cost_usd
from app.services.plans import ai_limit

_PENDING = "pending"
# Reading an invoice from text, voice, a photo or a PDF. Everything else is a
# helper: "Improve" and reminder drafts.
EXTRACTION = ("extract", "extract_file")
# A claim older than this belongs to a request that died before settling.
_CLAIM_LIFETIME = timedelta(minutes=10)


def month_start(now: datetime | None = None) -> datetime:
    """First instant of the current calendar month, UTC.

    A calendar month rather than a rolling 30 days: a user can predict when
    their quota resets, and "resets on the 1st" needs no explaining.
    """
    now = now or datetime.now(UTC)
    return now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)


def is_extraction(feature: str) -> bool:
    return feature in EXTRACTION


def limit(user: User, feature: str = "extract") -> int:
    """The allowance this feature draws from."""
    if user.is_pro or is_extraction(feature):
        return ai_limit(user)
    return settings.ai_free_assist_monthly_quota


async def used(session: AsyncSession, user: User, feature: str = "extract") -> int:
    """Calls counted against the allowance `feature` draws from.

    Pro: every feature, this month. Free: readings ever, or helpers this month.
    """
    query = (
        select(func.count())
        .select_from(AiUsageLog)
        .where(
            AiUsageLog.user_id == user.id,
            or_(
                AiUsageLog.input_tokens > 0,
                and_(
                    AiUsageLog.error == _PENDING,
                    AiUsageLog.created_at > datetime.now(UTC) - _CLAIM_LIFETIME,
                ),
            ),
        )
    )
    if user.is_pro:
        query = query.where(AiUsageLog.created_at >= month_start())
    elif is_extraction(feature):
        query = query.where(AiUsageLog.feature.in_(EXTRACTION))
    else:
        query = query.where(
            AiUsageLog.feature.not_in(EXTRACTION),
            AiUsageLog.created_at >= month_start(),
        )
    return await session.scalar(query) or 0


async def remaining(session: AsyncSession, user: User, feature: str = "extract") -> int:
    return max(0, limit(user, feature) - await used(session, user, feature))


async def claim(session: AsyncSession, user: User, *, feature: str) -> AiUsageLog:
    """Take one use from the quota, or raise 429. Commits.

    Locks the user's row so that simultaneous requests are counted one at a
    time, and releases it before the slow call to the model.
    """
    await session.execute(select(User.id).where(User.id == user.id).with_for_update())

    recent = await session.scalar(
        select(func.count())
        .select_from(AiUsageLog)
        .where(
            AiUsageLog.user_id == user.id,
            AiUsageLog.created_at > datetime.now(UTC) - timedelta(minutes=1),
        )
    )
    if (recent or 0) >= settings.ai_max_per_minute:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="That's a lot of AI requests at once. Wait a minute and try again.",
            headers={"Retry-After": "60"},
        )

    if await remaining(session, user, feature) <= 0:
        allowance = limit(user, feature)
        if user.is_pro:
            detail = (
                f"You've used all {allowance} AI uses for this month. "
                "The limit resets on the 1st."
            )
        elif is_extraction(feature):
            detail = f"You've used all {allowance} free AI invoice readings."
        else:
            detail = (
                f"You've used all {allowance} free Improve and reminder uses this "
                "month. They come back on the 1st."
            )
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail=detail)

    entry = AiUsageLog(
        user_id=user.id,
        feature=feature,
        model=settings.ai_model,
        succeeded=False,
        error=_PENDING,
    )
    session.add(entry)
    await session.commit()
    return entry


async def settle(
    session: AsyncSession,
    entry: AiUsageLog,
    *,
    input_tokens: int,
    output_tokens: int,
    error: str | None = None,
) -> None:
    """Record what the call cost. Commits, so a failed request is kept too."""
    entry.input_tokens = input_tokens
    entry.output_tokens = output_tokens
    entry.cost_usd = cost_usd(
        model=entry.model, input_tokens=input_tokens, output_tokens=output_tokens
    )
    entry.succeeded = error is None
    entry.error = error[:500] if error else None
    await session.commit()
