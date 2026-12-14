"""The calls we make to Paddle, and checking the ones it makes to us.

Paddle is the merchant of record: it is the seller on the customer's receipt,
and collects and pays sales tax worldwide. We never see a card number.

https://developer.paddle.com/api-reference
"""

from __future__ import annotations

import hashlib
import hmac
import logging
import time

import httpx

from app.config import settings

logger = logging.getLogger(__name__)

# How old a signed webhook may be. Paddle's own libraries use 5 seconds, which
# rejects real events if our clock is slightly off. A longer window is safe
# because applying the same event twice changes nothing.
_TOLERANCE_SECONDS = 300


class PaddleError(RuntimeError):
    """Paddle refused a request or could not be reached."""

    def __init__(self, message: str, *, code: str = "") -> None:
        super().__init__(message)
        self.code = code


def _base_url() -> str:
    return (
        "https://sandbox-api.paddle.com"
        if settings.paddle_sandbox
        else "https://api.paddle.com"
    )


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
        raise PaddleError("Could not reach Paddle.") from exc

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
    raise PaddleError(
        error.get("detail") or f"HTTP {response.status_code}", code=error.get("code", "")
    )


async def create_transaction(*, price_id: str, user_id: str) -> str:
    """Start a purchase and return its id, for the checkout to open.

    Made here rather than in the browser so that who it is for, and what it
    costs, can't be edited on the way. Paddle copies `custom_data` onto the
    subscription, and that is how its webhooks say whose it is.
    """
    data = await _call(
        "POST",
        "/transactions",
        {
            "items": [{"price_id": price_id, "quantity": 1}],
            "custom_data": {"user_id": user_id},
        },
    )
    return data["id"]


async def get_price(price_id: str) -> dict:
    return await _call("GET", f"/prices/{price_id}")


async def cancel(subscription_id: str, *, immediately: bool) -> dict:
    """Cancel, and return the subscription as it now stands."""
    return await _call(
        "POST",
        f"/subscriptions/{subscription_id}/cancel",
        {"effective_from": "immediately" if immediately else "next_billing_period"},
    )


async def keep(subscription_id: str) -> dict:
    """Undo a cancellation that hasn't taken effect yet."""
    return await _call(
        "PATCH", f"/subscriptions/{subscription_id}", {"scheduled_change": None}
    )


async def portal_url(customer_id: str, subscription_ids: list[str]) -> str:
    """A signed-in link to Paddle's page for cards and receipts. It is temporary,
    so make one when it is needed and never store it."""
    data = await _call(
        "POST",
        f"/customers/{customer_id}/portal-sessions",
        {"subscription_ids": subscription_ids},
    )
    return data["urls"]["general"]["overview"]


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
    return any(
        hmac.compare_digest(expected.encode(), s.encode()) for s in signatures
    )
