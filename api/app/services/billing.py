"""Turning what Paddle tells us into who has Pro.

Three things about Paddle's events shape this file. They can arrive more than
once, they can arrive out of order, and each carries the whole subscription
rather than what changed. So there is no logic per event type: whatever the
event, store the state it carries if it is newer than what we have, then work
out from all of a user's subscriptions what they have paid for.
"""

from __future__ import annotations

import logging
import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models import Subscription, User

logger = logging.getLogger(__name__)

# Still being billed, or about to be.
LIVE = ("active", "trialing", "past_due")


def _when(value: object) -> datetime | None:
    if not value:
        return None
    parsed = datetime.fromisoformat(str(value))
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)


def _is_for_pro(entity: dict) -> bool:
    """Whether it is for our product.

    Our public checkout token lets anyone open a checkout for anything this
    Paddle account sells, with any account id attached. The product is what
    stops something cheaper from counting as Pro.
    """
    return any(
        (item.get("price") or {}).get("product_id") == settings.paddle_product_id
        for item in entity.get("items") or []
    )


def user_id_of(entity: dict) -> uuid.UUID | None:
    try:
        return uuid.UUID(str((entity.get("custom_data") or {}).get("user_id")))
    except ValueError:
        return None


def paid_through(row: Subscription) -> datetime | None:
    """Until when this subscription entitles its owner to Pro, before grace."""
    if row.status in ("active", "trialing"):
        return row.ends_at or row.current_period_end
    if row.status == "past_due":
        # Not the period end: Paddle moves on to the next period when it tries to
        # charge for it, so that date is for time nobody has paid for.
        return row.past_due_since
    return None


async def apply(session: AsyncSession, entity: dict, occurred_at: datetime) -> bool:
    """Record a subscription's state. Returns True if this started a new one.

    Safe to call with the same state twice, or with an old one.
    """
    if not _is_for_pro(entity):
        logger.info("Ignoring subscription %s: not the Pro product", entity.get("id"))
        return False

    user_id = user_id_of(entity)
    if user_id is not None and await session.get(User, user_id) is None:
        user_id = None

    # Two events for a new subscription can arrive together. Whichever is first
    # makes the row, and both then wait their turn for it.
    created = await session.scalar(
        insert(Subscription)
        .values(
            id=uuid.uuid4(),
            user_id=user_id,
            provider="paddle",
            provider_sub_id=entity["id"],
            provider_customer_id=entity["customer_id"],
            status=entity["status"],
            interval="",
            occurred_at=occurred_at,
            raw_payload={},
        )
        .on_conflict_do_nothing(index_elements=[Subscription.provider_sub_id])
        .returning(Subscription.id)
    )
    row = await session.scalar(
        select(Subscription)
        .where(Subscription.provider_sub_id == entity["id"])
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    assert row is not None
    if occurred_at < row.occurred_at:
        return False

    change = entity.get("scheduled_change") or {}
    row.status = entity["status"]
    row.interval = (entity.get("billing_cycle") or {}).get("interval", "")
    row.current_period_end = _when(
        (entity.get("current_billing_period") or {}).get("ends_at")
    )
    row.ends_at = (
        _when(change.get("effective_at")) if change.get("action") == "cancel" else None
    )
    if row.status == "past_due":
        row.past_due_since = row.past_due_since or occurred_at
    else:
        row.past_due_since = None
    row.occurred_at = occurred_at
    row.raw_payload = entity
    await session.flush()

    if row.user_id is None:
        if row.status in LIVE:
            # Somebody is paying and has nothing for it. A person has to look.
            logger.error(
                "Paddle subscription %s is live but belongs to no account", row.provider_sub_id
            )
        return False
    await _refresh(session, row.user_id)
    return created is not None


async def _refresh(session: AsyncSession, user_id: uuid.UUID) -> None:
    """Set what the user has paid for from all of their subscriptions."""
    user = await session.get(User, user_id, with_for_update=True)
    if user is None:
        return
    rows = await subscriptions_of(session, user)
    live = [r for r in rows if r.status in LIVE]
    if len(live) > 1:
        logger.error("User %s has %d live subscriptions", user.id, len(live))
    ends = [end for end in map(paid_through, rows) if end is not None]
    user.paid_until = max(ends, default=None)
    await session.flush()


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
