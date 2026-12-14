"""The calls we make to Paddle, and checking the ones it makes to us.

Paddle is the merchant of record: it is the seller on the customer's receipt,
and collects and pays sales tax worldwide. We never see a card number.

https://developer.paddle.com/api-reference
"""

from __future__ import annotations

import hashlib
import hmac
import json
import logging
import time
from collections.abc import Mapping
from datetime import UTC, datetime

import httpx

from app.config import settings
from app.models import User
from app.schemas.billing import Checkout, PaddleCheckout, PlanPrice
from app.services.payments import InvalidSignature, PaymentError, SubscriptionState

logger = logging.getLogger(__name__)

# How old a signed webhook may be. Paddle's own libraries use 5 seconds, which
# rejects real events if our clock is slightly off. A longer window is safe
# because applying the same event twice changes nothing.
_TOLERANCE_SECONDS = 300


def _base_url() -> str:
    return "https://sandbox-api.paddle.com" if settings.paddle_sandbox else "https://api.paddle.com"


async def _call(method: str, path: str, body: dict | None = None) -> dict:
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            response = await client.request(
                method,
                f"{_base_url()}{path}",
                json=body,
                headers={
                    "Authorization": f"Bearer {settings.paddle_api_key}",
                    "Paddle-Version": "1",
                },
            )
    except httpx.HTTPError as exc:
        logger.warning("Paddle %s %s failed: %s", method, path, exc)
        raise PaymentError("Could not reach Paddle.") from exc

    if response.is_success:
        return response.json()["data"]
    try:
        error = response.json()["error"]
    except (ValueError, KeyError):
        error = {}
    logger.error(
        "Paddle refused %s %s: HTTP %s %s %s",
        method,
        path,
        response.status_code,
        error.get("code"),
        error.get("detail"),
    )
    raise PaymentError(
        error.get("detail") or f"HTTP {response.status_code}", code=error.get("code", "")
    )


async def prices() -> dict[str, PlanPrice]:
    found = {}
    for interval, price_id in (
        ("month", settings.paddle_price_monthly),
        ("year", settings.paddle_price_yearly),
    ):
        data = await _call("GET", f"/prices/{price_id}")
        found[interval] = PlanPrice(
            amount_minor=int(data["unit_price"]["amount"]),
            currency=data["unit_price"]["currency_code"],
            tax="included" if data.get("tax_mode") == "internal" else "may_be_added",
        )
    return found


async def start_checkout(interval: str, user: User, customer_id: str | None) -> Checkout:
    """Start a purchase for the browser to open.

    Made here rather than in the browser so that who it is for, and what it
    costs, can't be edited on the way. Paddle copies `custom_data` onto the
    subscription, and that is how its webhooks say whose it is.
    """
    data = await _call(
        "POST",
        "/transactions",
        {
            "items": [
                {
                    "price_id": settings.paddle_price_yearly
                    if interval == "year"
                    else settings.paddle_price_monthly,
                    "quantity": 1,
                }
            ],
            "custom_data": {"user_id": str(user.id)},
        },
    )
    return Checkout(
        paddle=PaddleCheckout(
            transaction_id=data["id"],
            client_token=settings.paddle_client_token,
            sandbox=settings.paddle_sandbox,
        )
    )


async def cancel(subscription_id: str, *, immediately: bool) -> SubscriptionState:
    """Cancel, and return the subscription as it now stands."""
    try:
        entity = await _call(
            "POST",
            f"/subscriptions/{subscription_id}/cancel",
            {"effective_from": "immediately" if immediately else "next_billing_period"},
        )
    except PaymentError:
        # It may have ended already without us hearing. That is what was wanted.
        entity = await _call("GET", f"/subscriptions/{subscription_id}")
        if entity["status"] != "canceled":
            raise
    return _state(entity, entity.get("updated_at"))


async def keep(subscription_id: str) -> SubscriptionState:
    """Undo a cancellation that hasn't taken effect yet."""
    entity = await _call("PATCH", f"/subscriptions/{subscription_id}", {"scheduled_change": None})
    return _state(entity, entity.get("updated_at"))


async def portal_url(customer_id: str, subscription_ids: list[str]) -> str:
    """A signed-in link to Paddle's page for cards and receipts. It is temporary,
    so make one when it is needed and never store it."""
    data = await _call(
        "POST",
        f"/customers/{customer_id}/portal-sessions",
        {"subscription_ids": subscription_ids},
    )
    return data["urls"]["general"]["overview"]


async def read_webhook(headers: Mapping[str, str], body: bytes) -> SubscriptionState | None:
    """The subscription a webhook is about, or None for anything else."""
    if not signature_is_valid(headers.get("paddle-signature", ""), body):
        raise InvalidSignature
    event = json.loads(body)
    if not str(event.get("event_type", "")).startswith("subscription."):
        return None
    return _state(event["data"], event["occurred_at"])


def _when(value: object) -> datetime | None:
    if not value:
        return None
    parsed = datetime.fromisoformat(str(value))
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)


def _state(entity: dict, as_of: object) -> SubscriptionState:
    change = entity.get("scheduled_change") or {}
    return SubscriptionState(
        provider="paddle",
        id=entity["id"],
        customer_id=entity["customer_id"],
        status=entity["status"],
        interval=(entity.get("billing_cycle") or {}).get("interval", ""),
        user_id=str((entity.get("custom_data") or {}).get("user_id")),
        period_end=_when((entity.get("current_billing_period") or {}).get("ends_at")),
        ends_at=_when(change.get("effective_at")) if change.get("action") == "cancel" else None,
        is_pro=any(
            (item.get("price") or {}).get("product_id") == settings.paddle_product_id
            for item in entity.get("items") or []
        ),
        as_of=_when(as_of) or datetime.now(UTC),
        raw=entity,
    )


def signature_is_valid(header: str, body: bytes, *, now: float | None = None) -> bool:
    """Whether a webhook really came from Paddle.

    The header is `ts=...;h1=...`. While a secret is being replaced there is
    more than one h1, and any of them will do.
    """
    timestamp = ""
    signatures = []
    for part in header.split(";"):
        name, _, value = part.strip().partition("=")
        if name == "ts":
            timestamp = value
        elif name == "h1":
            signatures.append(value)
    if not (timestamp.isascii() and timestamp.isdigit()):
        return False
    if abs((now or time.time()) - int(timestamp)) > _TOLERANCE_SECONDS:
        return False
    expected = hmac.new(
        settings.paddle_webhook_secret.encode(),
        timestamp.encode() + b":" + body,
        hashlib.sha256,
    ).hexdigest()
    return any(hmac.compare_digest(expected.encode(), s.encode()) for s in signatures)
