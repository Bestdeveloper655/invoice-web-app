"""Turning what Stripe or Paddle tells us into who has Pro.

Their notifications can arrive more than once and out of order. So there is no
logic per event: whatever happened, store the subscription's state if it is newer
than what we have, then work out from all of a user's subscriptions what they
have paid for.
"""

from __future__ import annotations

import logging
import uuid
from datetime import datetime
from types import ModuleType

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Subscription, User
from app.services import paddle, stripe
from app.services.payments import SubscriptionState

logger = logging.getLogger(__name__)

# Being billed, or about to be.
LIVE = ("active", "trialing", "past_due")
# Finished for good. Anything else could still come back and charge someone.
_OVER = ("canceled", "incomplete_expired")

PROVIDERS: dict[str, ModuleType] = {"stripe": stripe, "paddle": paddle}


def paid_through(row: Subscription) -> datetime | None:
    """Until when this subscription entitles its owner to Pro, before grace."""
    if row.status in ("active", "trialing"):
        return row.ends_at or row.current_period_end
    if row.status == "past_due":
        # Not the period end: the next period begins when payment for it is tried,
        # so that date is for time nobody has paid for.
        return row.past_due_since
    return None


async def apply(session: AsyncSession, state: SubscriptionState) -> User | None:
    """Record a subscription's state. Returns the user if this is them starting it.

    Safe to call with the same state twice, or with an old one.
    """
    if not state.is_pro:
        # With Paddle, anyone can open a checkout for anything its account sells,
        # with any account id attached. This stops something cheaper counting.
        logger.info("Ignoring %s subscription %s: not Pro", state.provider, state.id)
        return None

    try:
        user = await session.get(User, uuid.UUID(state.user_id))
    except ValueError:
        user = None

    # Two events for a new subscription can arrive together. Whichever is first
    # makes the row, and both then wait their turn for it.
    created = await session.scalar(
        insert(Subscription)
        .values(
            id=uuid.uuid4(),
            user_id=user.id if user else None,
            provider=state.provider,
            provider_sub_id=state.id,
            provider_customer_id=state.customer_id,
            status=state.status,
            interval=state.interval,
            occurred_at=state.as_of,
            raw_payload={},
        )
        .on_conflict_do_nothing(index_elements=[Subscription.provider_sub_id])
        .returning(Subscription.id)
    )
    row = await session.scalar(
        select(Subscription)
        .where(Subscription.provider_sub_id == state.id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    assert row is not None
    if state.as_of < row.occurred_at:
        return None

    was_live = created is None and row.status in LIVE
    row.status = state.status
    row.interval = state.interval
    row.current_period_end = state.period_end
    row.ends_at = state.ends_at
    if state.status == "past_due":
        row.past_due_since = row.past_due_since or state.as_of
    else:
        row.past_due_since = None
    row.occurred_at = state.as_of
    row.raw_payload = state.raw
    await session.flush()

    if row.user_id is None:
        if row.status in LIVE:
            # Somebody is paying and has nothing for it. A person has to look.
            logger.error(
                "%s subscription %s is live but belongs to no account",
                state.provider,
                state.id,
            )
        return None
    owner = await _refresh(session, row.user_id)
    return owner if row.status in LIVE and not was_live else None


async def _refresh(session: AsyncSession, user_id: uuid.UUID) -> User | None:
    """Set what the user has paid for from all of their subscriptions."""
    user = await session.get(User, user_id, with_for_update=True)
    if user is None:
        return None
    rows = await subscriptions_of(session, user)
    live = [r for r in rows if r.status in LIVE]
    if len(live) > 1:
        logger.error("User %s has %d live subscriptions", user.id, len(live))
    ends = [end for end in map(paid_through, rows) if end is not None]
    user.paid_until = max(ends, default=None)
    await session.flush()
    return user


async def subscriptions_of(session: AsyncSession, user: User) -> list[Subscription]:
    """Newest first."""
    rows = await session.scalars(
        select(Subscription)
        .where(Subscription.user_id == user.id)
        .order_by(Subscription.created_at.desc())
    )
    return list(rows)


async def live_subscriptions(session: AsyncSession, user: User) -> list[Subscription]:
    return [r for r in await subscriptions_of(session, user) if r.status in LIVE]


async def end_all(session: AsyncSession, user: User) -> None:
    """Stop every subscription now, so that nothing can be charged again. Raises
    PaymentError if any of them can't be stopped."""
    for row in await subscriptions_of(session, user):
        if row.status not in _OVER:
            await PROVIDERS[row.provider].cancel(row.provider_sub_id, immediately=True)
