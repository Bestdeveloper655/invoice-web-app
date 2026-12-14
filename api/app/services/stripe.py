"""The calls we make to Stripe, and checking the ones it makes to us.

Customers pay on Stripe's own page, so no card number reaches this site. What we
sell is found by name rather than by configured ids: `setup()` makes a product
with a fixed id and prices with fixed lookup keys, the same in test and live.

https://docs.stripe.com/api
"""

from __future__ import annotations

import hashlib
import hmac
import json
import logging
import time
from collections.abc import Mapping
from datetime import UTC, datetime
from urllib.parse import quote, urlencode

import httpx

from app.config import settings
from app.models import User
from app.schemas.billing import Checkout, PlanPrice
from app.services.payments import InvalidSignature, PaymentError, SubscriptionState

logger = logging.getLogger(__name__)

_API = "https://api.stripe.com"
# Sent with every call, so that Stripe changing the account's default can't
# change what we get back.
_VERSION = "2026-11-18.endive"
_TOLERANCE_SECONDS = 300

# Entitlement follows the product, so a new price doesn't cut off people paying
# an old one.
PRODUCT = "invoice_pro"
_LOOKUP_KEYS = {"month": "invoice_pro_month", "year": "invoice_pro_year"}
# "Software as a service, business use", which Stripe will manage tax for.
_TAX_CODE = "txcd_10103001"
_EVENTS = [
    f"customer.subscription.{name}"
    for name in ("created", "updated", "deleted", "paused", "resumed")
]


def _form(value: object, prefix: str = "") -> list[tuple[str, str]]:
    """Stripe's way of nesting: {"a": {"b": [1]}} -> a[b][0]=1."""
    if isinstance(value, dict):
        pairs = [(f"{prefix}[{k}]" if prefix else str(k), v) for k, v in value.items()]
    elif isinstance(value, list):
        pairs = [(f"{prefix}[{i}]", v) for i, v in enumerate(value)]
    else:
        if isinstance(value, bool):
            value = str(value).lower()
        return [(prefix, str(value))]
    return [pair for name, v in pairs for pair in _form(v, name)]


async def _call(method: str, path: str, params: dict | None = None) -> dict:
    query = urlencode(_form(params or {}))
    url = f"{_API}{path}"
    if method == "GET" and query:
        url, query = f"{url}?{query}", ""
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            response = await client.request(
                method,
                url,
                content=query or None,
                headers={
                    "Authorization": f"Bearer {settings.stripe_secret_key}",
                    "Stripe-Version": _VERSION,
                    "Content-Type": "application/x-www-form-urlencoded",
                },
            )
    except httpx.HTTPError as exc:
        logger.warning("Stripe %s %s failed: %s", method, path, exc)
        raise PaymentError("Could not reach Stripe.") from exc

    if response.is_success:
        return response.json()
    try:
        error = response.json()["error"]
    except (ValueError, KeyError):
        error = {}
    code = error.get("code") or error.get("type") or ""
    message = error.get("message") or f"HTTP {response.status_code}"
    logger.error("Stripe refused %s %s: %s %s", method, path, code, message)
    raise PaymentError(message, code=code)


async def _prices() -> dict[str, dict]:
    """The prices on sale now, by interval."""
    found = await _call(
        "GET", "/v1/prices", {"lookup_keys": list(_LOOKUP_KEYS.values()), "active": True}
    )
    by_key = {price["lookup_key"]: price for price in found["data"]}
    missing = [key for key in _LOOKUP_KEYS.values() if key not in by_key]
    if missing:
        raise PaymentError(
            "Stripe has no Pro prices yet. Run `python -m app.cli setup-stripe`.",
            code="not_set_up",
        )
    return {interval: by_key[key] for interval, key in _LOOKUP_KEYS.items()}


async def prices() -> dict[str, PlanPrice]:
    return {
        interval: PlanPrice(
            amount_minor=_from_stripe(price["unit_amount"], price["currency"]),
            currency=price["currency"].upper(),
            tax="none"
            if settings.stripe_tax == "none"
            else "included"
            if price.get("tax_behavior") == "inclusive"
            else "may_be_added",
        )
        for interval, price in (await _prices()).items()
    }


async def start_checkout(interval: str, user: User, customer_id: str | None) -> Checkout:
    """Start a purchase and return the address of Stripe's payment page.

    The account it is for travels in the subscription's metadata, which only we
    can write, and comes back with it.
    """
    base = settings.app_base_url.rstrip("/")
    params: dict = {
        "mode": "subscription",
        "line_items": [{"price": (await _prices())[interval]["id"], "quantity": 1}],
        "success_url": f"{base}/pricing?paid=1",
        "cancel_url": f"{base}/pricing",
        "client_reference_id": str(user.id),
        "subscription_data": {"metadata": {"user_id": str(user.id)}},
    }
    if customer_id:
        params["customer"] = customer_id  # Keeps all of their receipts together.
    else:
        params["customer_email"] = user.email
    if settings.stripe_tax == "automatic":
        params["automatic_tax"] = {"enabled": True}
        if customer_id:
            params["customer_update"] = {"address": "auto"}
    elif settings.stripe_tax == "managed":
        params["managed_payments"] = {"enabled": True}
    session = await _call("POST", "/v1/checkout/sessions", params)
    return Checkout(url=session["url"])


def _path(subscription_id: str) -> str:
    return f"/v1/subscriptions/{quote(subscription_id, safe='')}"


async def _fetch(subscription_id: str) -> SubscriptionState:
    """The subscription as it is now.

    Dated from before the request, not after. Whatever changes next sends its own
    webhook, whose fetch starts later still, so the newest state always wins.
    """
    as_of = datetime.now(UTC)
    return _state(await _call("GET", _path(subscription_id)), as_of)


async def cancel(subscription_id: str, *, immediately: bool) -> SubscriptionState:
    """Cancel, and return the subscription as it now stands."""
    as_of = datetime.now(UTC)
    try:
        if immediately:
            entity = await _call("DELETE", _path(subscription_id))
        else:
            entity = await _call("POST", _path(subscription_id), {"cancel_at_period_end": True})
    except PaymentError:
        # It may have ended already without us hearing. That is what was wanted.
        state = await _fetch(subscription_id)
        if state.status != "canceled":
            raise
        return state
    return _state(entity, as_of)


async def keep(subscription_id: str) -> SubscriptionState:
    """Undo a cancellation that hasn't taken effect yet."""
    as_of = datetime.now(UTC)
    current = await _call("GET", _path(subscription_id))
    # Cancelling from Stripe's side can set a date without the flag. Each is
    # undone in its own way, and Stripe won't take both at once.
    change = (
        {"cancel_at_period_end": False}
        if current.get("cancel_at_period_end")
        else {"cancel_at": ""}
    )
    return _state(await _call("POST", _path(subscription_id), change), as_of)


async def portal_url(customer_id: str, subscription_ids: list[str]) -> str:
    """A signed-in link to Stripe's page for cards and receipts. It is temporary,
    so make one when it is needed and never store it."""
    configuration = await _portal_configuration()
    session = await _call(
        "POST",
        "/v1/billing_portal/sessions",
        {
            "customer": customer_id,
            "return_url": f"{settings.app_base_url.rstrip('/')}/settings",
            **({"configuration": configuration} if configuration else {}),
        },
    )
    return session["url"]


async def _portal_configuration() -> str | None:
    found = await _call("GET", "/v1/billing_portal/configurations", {"active": True, "limit": 100})
    for item in found["data"]:
        if (item.get("metadata") or {}).get("made_for") == PRODUCT:
            return item["id"]
    return None


async def read_webhook(headers: Mapping[str, str], body: bytes) -> SubscriptionState | None:
    """The subscription a webhook is about, or None for anything else.

    Stripe doesn't deliver in order, and dates events only to the second, so a
    purchase can send "created" and "active" that can't be told apart. The event
    is taken as a hint that something changed, and the current state is fetched.
    """
    if not signature_is_valid(headers.get("stripe-signature", ""), body):
        raise InvalidSignature
    event = json.loads(body)
    if event.get("type") not in _EVENTS:
        return None
    return await _fetch(event["data"]["object"]["id"])


def signature_is_valid(header: str, body: bytes, *, now: float | None = None) -> bool:
    """Whether a webhook really came from Stripe.

    The header is `t=...,v1=...`, possibly with more than one v1 while a secret
    is being replaced, and other schemes to be ignored.
    """
    timestamp = ""
    signatures = []
    for part in header.split(","):
        name, _, value = part.strip().partition("=")
        if name == "t":
            timestamp = value
        elif name == "v1":
            signatures.append(value)
    if not (timestamp.isascii() and timestamp.isdigit()):
        return False
    if abs((now or time.time()) - int(timestamp)) > _TOLERANCE_SECONDS:
        return False
    expected = hmac.new(
        settings.stripe_webhook_secret.encode(),
        timestamp.encode() + b"." + body,
        hashlib.sha256,
    ).hexdigest()
    return any(hmac.compare_digest(expected.encode(), s.encode()) for s in signatures)


def _when(seconds: int | None) -> datetime | None:
    return datetime.fromtimestamp(seconds, UTC) if seconds else None


def _state(entity: dict, as_of: datetime) -> SubscriptionState:
    items = (entity.get("items") or {}).get("data") or []
    ours = [i for i in items if (i.get("price") or {}).get("product") == PRODUCT]
    item = (ours or items or [{}])[0]
    period_end = _when(item.get("current_period_end"))
    ends_at = _when(entity.get("cancel_at"))
    if ends_at is None and entity.get("cancel_at_period_end"):
        ends_at = period_end
    customer = entity["customer"]
    return SubscriptionState(
        provider="stripe",
        id=entity["id"],
        customer_id=customer if isinstance(customer, str) else customer["id"],
        status=entity["status"],
        interval=((item.get("price") or {}).get("recurring") or {}).get("interval", ""),
        user_id=str((entity.get("metadata") or {}).get("user_id")),
        period_end=period_end,
        ends_at=ends_at,
        is_pro=bool(ours),
        as_of=as_of,
        raw=entity,
    )


# Neither of these has decimals, but Stripe still counts them in hundredths.
_HUNDREDTHS = {"ISK", "UGX"}


def _to_stripe(amount_minor: int, currency: str) -> int:
    return amount_minor * 100 if currency.upper() in _HUNDREDTHS else amount_minor


def _from_stripe(amount: int, currency: str) -> int:
    return amount // 100 if currency.upper() in _HUNDREDTHS else amount


async def setup(
    *, monthly: int, yearly: int, currency: str, webhook_url: str | None
) -> tuple[list[str], str | None]:
    """Make what the app needs in a Stripe account. Safe to run again.

    Returns what was done, and the webhook's secret if one was made: Stripe only
    ever shows that once. Amounts are in the currency's minor units.
    """
    done = []
    try:
        await _call("GET", f"/v1/products/{PRODUCT}")
        done.append("Product: already there")
    except PaymentError as exc:
        if exc.code != "resource_missing":
            raise
        await _call("POST", "/v1/products", {"id": PRODUCT, "name": "Pro", "tax_code": _TAX_CODE})
        done.append("Product: made")

    found = await _call("GET", "/v1/prices", {"lookup_keys": list(_LOOKUP_KEYS.values())})
    current = {price["lookup_key"]: price for price in found["data"]}
    for interval, amount in (("month", monthly), ("year", yearly)):
        key = _LOOKUP_KEYS[interval]
        wanted = (_to_stripe(amount, currency), currency.lower())
        price = current.get(key)
        if price and (price["unit_amount"], price["currency"]) == wanted:
            done.append(f"Price for a {interval}: already there")
            continue
        # A price can't be edited. The new one takes over the name, and people
        # already subscribed go on paying the old one.
        await _call(
            "POST",
            "/v1/prices",
            {
                "product": PRODUCT,
                "unit_amount": wanted[0],
                "currency": wanted[1],
                "recurring": {"interval": interval},
                "lookup_key": key,
                "transfer_lookup_key": True,
                "tax_behavior": "exclusive",
            },
        )
        done.append(f"Price for a {interval}: {'replaced' if price else 'made'}")

    if await _portal_configuration():
        done.append("Billing page: already there")
    else:
        # Cancelling is left out because Settings does it, with our own wording.
        await _call(
            "POST",
            "/v1/billing_portal/configurations",
            {
                "features": {
                    "payment_method_update": {"enabled": True},
                    "invoice_history": {"enabled": True},
                    "customer_update": {
                        "enabled": True,
                        "allowed_updates": ["email", "address", "tax_id"],
                    },
                },
                "metadata": {"made_for": PRODUCT},
            },
        )
        done.append("Billing page: made")

    if webhook_url is None:
        return done, None
    hooks = await _call("GET", "/v1/webhook_endpoints", {"limit": 100})
    if any(hook["url"] == webhook_url for hook in hooks["data"]):
        done.append("Webhook: already there. Its secret is in the Stripe dashboard")
        return done, None
    hook = await _call(
        "POST",
        "/v1/webhook_endpoints",
        {"url": webhook_url, "enabled_events": _EVENTS, "api_version": _VERSION},
    )
    done.append("Webhook: made")
    return done, hook["secret"]
