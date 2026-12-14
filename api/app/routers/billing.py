"""Buying Pro, managing it, and hearing from Paddle about it."""

from __future__ import annotations

import json
import logging
import time
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    HTTPException,
    Request,
    Response,
    status,
)
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.deps import CurrentUser, SessionDep
from app.auth.rate_limit import enforce_rate
from app.config import settings
from app.models import Subscription, User
from app.schemas.billing import (
    BillingStatus,
    Checkout,
    CheckoutRequest,
    CheckoutSetup,
    PlanLimits,
    PlanPrice,
    Plans,
    PortalLink,
)
from app.services import billing, paddle
from app.services.events import EventName, track

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/billing", tags=["billing"])

_PRICES_FOR_SECONDS = 3600
_RETRY_AFTER_SECONDS = 60
# (good until, prices). The prices are None if Paddle has never answered.
_prices: tuple[float, dict[str, PlanPrice] | None] = (0.0, None)


def _require_configured() -> None:
    if not settings.billing_configured:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, "Pro isn't on sale yet."
        )


async def _buyer(user: CurrentUser) -> User:
    if user.team_owner_id is not None:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "You're on a team. Its owner looks after the plan.",
        )
    return user


Buyer = Annotated[User, Depends(_buyer)]


async def _load_prices() -> dict[str, PlanPrice] | None:
    """Prices as Paddle has them, so the page can't advertise one amount and the
    checkout charge another. Remembered for an hour."""
    global _prices
    if not settings.billing_configured:
        return None
    if _prices[0] > time.monotonic():
        return _prices[1]
    try:
        found = {}
        for interval, price_id in (
            ("month", settings.paddle_price_monthly),
            ("year", settings.paddle_price_yearly),
        ):
            data = await paddle.get_price(price_id)
            found[interval] = PlanPrice(
                amount_minor=int(data["unit_price"]["amount"]),
                currency=data["unit_price"]["currency_code"],
                tax_included=data.get("tax_mode") == "internal",
            )
    except (paddle.PaddleError, KeyError, ValueError):
        logger.exception("Could not load prices from Paddle")
        # An hour-old price is better than taking Pro off sale over a blip. Wait a
        # minute before asking again: this page is public.
        _prices = (time.monotonic() + _RETRY_AFTER_SECONDS, _prices[1])
        return _prices[1]
    _prices = (time.monotonic() + _PRICES_FOR_SECONDS, found)
    return found


@router.get("/plans", response_model=Plans)
async def plans():
    return Plans(
        prices=await _load_prices(),
        limits=PlanLimits(
            free_history=settings.free_history_limit,
            free_ai=settings.ai_free_lifetime_quota,
            pro_ai=settings.ai_pro_monthly_quota,
            free_emails=settings.free_emails_per_month,
            pro_emails=settings.pro_emails_per_month,
            team_members=settings.team_member_limit,
        ),
    )


@router.get("/setup", response_model=CheckoutSetup)
async def setup():
    """For the page Paddle's own emails link to. The token is a public one, made
    to be used in a browser."""
    _require_configured()
    return CheckoutSetup(
        client_token=settings.paddle_client_token, sandbox=settings.paddle_sandbox
    )


@router.post("/checkout", response_model=Checkout)
async def checkout(body: CheckoutRequest, user: Buyer, session: SessionDep):
    _require_configured()
    if await billing.live_subscriptions(session, user):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "You already have a Pro subscription. You can manage it in Settings.",
        )
    await enforce_rate(
        session, key=f"checkout:{user.id}", limit=20, window=timedelta(hours=1)
    )
    price_id = (
        settings.paddle_price_yearly
        if body.interval == "year"
        else settings.paddle_price_monthly
    )
    try:
        transaction_id = await paddle.create_transaction(
            price_id=price_id, user_id=str(user.id)
        )
    except paddle.PaddleError as exc:
        raise HTTPException(
            status.HTTP_502_BAD_GATEWAY,
            "The checkout couldn't be started. You haven't been charged. Try again.",
        ) from exc
    return Checkout(
        transaction_id=transaction_id,
        client_token=settings.paddle_client_token,
        sandbox=settings.paddle_sandbox,
    )


@router.get("", response_model=BillingStatus)
async def read(user: Buyer, session: SessionDep):
    return await _status(session, user)


async def _status(session: AsyncSession, user: User) -> BillingStatus:
    for_sale = settings.billing_configured
    live = await billing.live_subscriptions(session, user)
    if live:
        row = live[0]
        interval = row.interval if row.interval in ("month", "year") else None
        if row.status == "past_due":
            since = row.past_due_since or row.occurred_at
            return BillingStatus(
                state="past_due",
                interval=interval,
                date=since + timedelta(days=settings.plan_grace_days),
                for_sale=for_sale,
            )
        return BillingStatus(
            state="ending" if row.ends_at else "active",
            interval=interval,
            date=row.ends_at or row.current_period_end,
            for_sale=for_sale,
        )
    if user.is_pro:
        return BillingStatus(
            state="granted", date=user.plan_expires_at, for_sale=for_sale
        )
    return BillingStatus(state="none", for_sale=for_sale)


def _refused(exc: paddle.PaddleError) -> HTTPException:
    if "locked" in exc.code or "renew" in exc.code:
        return HTTPException(
            status.HTTP_409_CONFLICT,
            "Your plan is renewing right now. Try again in an hour.",
        )
    return HTTPException(
        status.HTTP_502_BAD_GATEWAY, "That didn't go through. Nothing has changed."
    )


async def _apply_reply(session: AsyncSession, entity: dict) -> None:
    """Use Paddle's answer straight away instead of waiting for its webhook."""
    await billing.apply(
        session,
        entity,
        datetime.fromisoformat(entity["updated_at"])
        if entity.get("updated_at")
        else datetime.now(UTC),
    )


@router.post("/cancel", response_model=BillingStatus)
async def cancel(user: Buyer, session: SessionDep):
    """Stop renewing. Pro stays until the end of what has been paid for."""
    _require_configured()
    live = await billing.live_subscriptions(session, user)
    if not live:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "You don't have a subscription to cancel."
        )
    # All of them: if two were ever bought by mistake, both should stop.
    for row in live:
        if row.ends_at is None:
            try:
                # With a payment outstanding there is no paid time left to keep,
                # and cancelling now also stops further attempts on the card.
                entity = await paddle.cancel(
                    row.provider_sub_id, immediately=row.status == "past_due"
                )
            except paddle.PaddleError as exc:
                raise _refused(exc) from exc
            await _apply_reply(session, entity)
    return await _status(session, user)


@router.post("/keep", response_model=BillingStatus)
async def keep(user: Buyer, session: SessionDep):
    """Change your mind about cancelling, before it takes effect."""
    _require_configured()
    ending = [r for r in await billing.live_subscriptions(session, user) if r.ends_at]
    if not ending:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "There is no cancellation to undo."
        )
    try:
        entity = await paddle.keep(ending[0].provider_sub_id)
    except paddle.PaddleError as exc:
        raise _refused(exc) from exc
    await _apply_reply(session, entity)
    return await _status(session, user)


@router.post("/portal", response_model=PortalLink)
async def portal(user: Buyer, session: SessionDep):
    """A link to change the card or download receipts."""
    _require_configured()
    rows = await billing.subscriptions_of(session, user)
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "You haven't bought Pro.")
    customer_id = rows[0].provider_customer_id

    # Paddle files purchases under the email typed at checkout, and nobody has to
    # prove it is theirs. Someone who typed another customer's would share that
    # customer's record, and this link would open it: their receipts, their card,
    # their subscription. So only where no other account has used it.
    shared = await session.scalar(
        select(func.count())
        .select_from(Subscription)
        .where(
            Subscription.provider_customer_id == customer_id,
            or_(Subscription.user_id.is_(None), Subscription.user_id != user.id),
        )
    )
    if shared:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Use the link in your receipt email from Paddle to change your card or "
            "see receipts.",
        )
    try:
        url = await paddle.portal_url(
            customer_id, [r.provider_sub_id for r in rows if r.status in billing.LIVE]
        )
    except paddle.PaddleError as exc:
        raise HTTPException(
            status.HTTP_502_BAD_GATEWAY, "Could not open the billing page. Try again."
        ) from exc
    return PortalLink(url=url)


@router.post("/webhook", include_in_schema=False)
async def webhook(
    request: Request, session: SessionDep, background: BackgroundTasks
) -> Response:
    """Paddle reporting a change.

    Anything but a 200 makes Paddle send it again for two days, so an error here
    that we can recover from is safe to raise. What can never succeed, such as an
    event we don't use, is answered with a 200 so that it stops.
    """
    _require_configured()
    body = await request.body()
    if not paddle.signature_is_valid(request.headers.get("paddle-signature", ""), body):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid signature.")

    event = json.loads(body)
    if str(event.get("event_type", "")).startswith("subscription."):
        entity = event["data"]
        started = await billing.apply(
            session, entity, datetime.fromisoformat(event["occurred_at"])
        )
        if started:
            background.add_task(track, EventName.UPGRADED, billing.user_id_of(entity))
    return Response(status_code=status.HTTP_200_OK)
