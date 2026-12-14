"""What is particular to Stripe, against a real database and a pretend Stripe."""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import json
import time
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select

from app import db
from app.config import Settings, settings
from app.models import Event, Subscription
from app.routers import billing as routes
from app.services import paddle, stripe
from app.services.payments import PaymentError

NOW = int(time.time())
MONTH = 30 * 86400


class FakeStripe:
    """Keeps subscriptions the way Stripe does and answers for them."""

    def __init__(self) -> None:
        self.subscriptions: dict[str, dict] = {}
        self.calls: list[tuple[str, str, dict]] = []

    def subscribe(self, user_id: str, sub_id: str = "sub_s1", **overrides) -> dict:
        self.subscriptions[sub_id] = {
            "id": sub_id,
            "status": "active",
            "customer": "cus_1",
            "metadata": {"user_id": user_id},
            "cancel_at_period_end": False,
            "cancel_at": None,
            "items": {
                "data": [
                    {
                        "current_period_end": NOW + MONTH,
                        "price": {
                            "id": "price_m",
                            "product": stripe.PRODUCT,
                            "recurring": {"interval": "month"},
                        },
                    }
                ]
            },
            **overrides,
        }
        return self.subscriptions[sub_id]

    async def __call__(self, method, path, params=None):
        params = params or {}
        self.calls.append((method, path, params))
        if path == "/v1/prices":
            return {
                "data": [
                    {
                        "id": "price_m",
                        "lookup_key": "invoice_pro_month",
                        "unit_amount": 700,
                        "currency": "usd",
                    },
                    {
                        "id": "price_y",
                        "lookup_key": "invoice_pro_year",
                        "unit_amount": 6000,
                        "currency": "usd",
                    },
                ]
            }
        if path == "/v1/checkout/sessions":
            return {"id": "cs_1", "url": "https://checkout.stripe.com/c/pay/cs_1"}
        if path == "/v1/billing_portal/configurations":
            return {
                "data": [
                    {"id": "bpc_other", "metadata": {}},
                    {"id": "bpc_ours", "metadata": {"made_for": stripe.PRODUCT}},
                ]
            }
        if path == "/v1/billing_portal/sessions":
            return {"url": "https://billing.stripe.com/p/session/x"}
        sub = self.subscriptions.get(path.removeprefix("/v1/subscriptions/"))
        if sub is None:
            raise PaymentError("No such subscription", code="resource_missing")
        if method == "DELETE":
            if sub["status"] == "canceled":
                raise PaymentError("No such subscription", code="resource_missing")
            sub["status"] = "canceled"
        if method == "POST":
            assert len(params) == 1, "Stripe takes one kind of cancellation at a time"
            if "cancel_at_period_end" in params:
                sub["cancel_at_period_end"] = params["cancel_at_period_end"]
            else:
                sub["cancel_at"] = None
        return json.loads(json.dumps(sub))


@pytest.fixture
def shop(monkeypatch):
    monkeypatch.setattr(settings, "stripe_secret_key", "sk_test_x")
    monkeypatch.setattr(settings, "stripe_webhook_secret", "whsec_x")
    monkeypatch.setattr(settings, "stripe_tax", "none")
    monkeypatch.setattr(routes, "_prices", (0.0, None))
    fake = FakeStripe()
    monkeypatch.setattr(stripe, "_call", fake)
    return fake


async def send(
    client, sub_id="sub_s1", *, kind="customer.subscription.updated", secret="whsec_x", shown=None
):
    """Deliver a webhook. `shown` is what the event claims, which may be out of
    date by the time it arrives."""
    body = json.dumps({"type": kind, "data": {"object": {"id": sub_id, **(shown or {})}}}).encode()
    ts = str(int(time.time()))
    v1 = hmac.new(secret.encode(), ts.encode() + b"." + body, hashlib.sha256).hexdigest()
    return await client.post(
        "/billing/webhook/stripe",
        content=body,
        headers={"Stripe-Signature": f"t={ts},v1={v1},v0=ignored"},
    )


async def me_of(client) -> dict:
    return (await client.get("/auth/me")).json()


async def test_checkout_sends_the_buyer_to_stripe(sign_up, shop):
    me = await sign_up()
    user_id = (await me_of(me))["id"]
    reply = (await me.post("/billing/checkout", json={"interval": "year"})).json()
    assert reply == {"url": "https://checkout.stripe.com/c/pay/cs_1", "paddle": None}
    _, _, params = shop.calls[-1]
    assert params["mode"] == "subscription"
    assert params["line_items"] == [{"price": "price_y", "quantity": 1}]
    assert params["subscription_data"] == {"metadata": {"user_id": user_id}}
    assert params["customer_email"] == me.email
    assert params["success_url"] == "http://localhost:3000/pricing?paid=1"
    assert "automatic_tax" not in params and "managed_payments" not in params


@pytest.mark.parametrize(
    "mode, param, shown",
    [
        ("none", None, "none"),
        ("automatic", "automatic_tax", "may_be_added"),
        ("managed", "managed_payments", "may_be_added"),
    ],
)
async def test_tax_modes(sign_up, shop, monkeypatch, mode, param, shown):
    monkeypatch.setattr(settings, "stripe_tax", mode)
    me = await sign_up()
    await me.post("/billing/checkout", json={"interval": "month"})
    sent = shop.calls[-1][2]
    for name in ("automatic_tax", "managed_payments"):
        assert (name in sent) is (name == param)
    plans = (await me.get("/billing/plans")).json()
    assert plans["provider"] == "stripe"
    assert plans["prices"]["month"] == {"amount_minor": 700, "currency": "USD", "tax": shown}


async def test_paying_turns_pro_on_and_is_counted_once(sign_up, client_for, shop):
    me, hook = await sign_up(), client_for()
    sub = shop.subscribe((await me_of(me))["id"], status="incomplete")
    # Stripe makes the subscription before the card has been charged.
    assert (await send(hook, kind="customer.subscription.created")).status_code == 200
    assert (await me_of(me))["plan"] == "free"
    sub["status"] = "active"
    replies = await asyncio.gather(*(send(hook) for _ in range(5)))
    assert {r.status_code for r in replies} == {200}
    assert (await me_of(me))["plan"] == "pro"
    async with db.session_factory()() as session:
        events = await session.scalars(select(Event).where(Event.name == "upgraded"))
        assert len(list(events)) == 1
        [row] = await session.scalars(select(Subscription))
    assert (row.provider, row.interval) == ("stripe", "month")
    assert int(row.current_period_end.timestamp()) == NOW + MONTH


async def test_an_out_of_date_event_cannot_undo_a_newer_one(sign_up, client_for, shop):
    """Stripe doesn't deliver in order, and its timestamps are whole seconds."""
    me, hook = await sign_up(), client_for()
    sub = shop.subscribe((await me_of(me))["id"])
    await send(hook)
    sub["status"] = "canceled"
    await send(hook, kind="customer.subscription.deleted")
    assert (await me_of(me))["plan"] == "free"
    await send(hook, kind="customer.subscription.created", shown={"status": "active"})
    assert (await me_of(me))["plan"] == "free"


async def test_forged_and_irrelevant_events(sign_up, client_for, shop):
    me, hook = await sign_up(), client_for()
    shop.subscribe((await me_of(me))["id"])
    assert (await send(hook, secret="whsec_guess")).status_code == 400
    assert (await send(hook, kind="invoice.paid")).status_code == 200
    assert shop.calls == []
    other = shop.subscribe((await me_of(me))["id"])
    other["items"]["data"][0]["price"]["product"] = "something_else"
    assert (await send(hook)).status_code == 200
    assert (await me_of(me))["plan"] == "free"


async def test_stripe_being_down_gets_the_event_sent_again(sign_up, client_for, shop, monkeypatch):
    async def down(*args):
        raise PaymentError("Could not reach Stripe.")

    monkeypatch.setattr(stripe, "_call", down)
    assert (await send(client_for())).status_code == 502


@pytest.mark.parametrize("status", ["unpaid", "paused", "canceled", "incomplete_expired"])
async def test_statuses_that_are_not_pro(sign_up, client_for, shop, status):
    me, hook = await sign_up(), client_for()
    sub = shop.subscribe((await me_of(me))["id"])
    await send(hook)
    sub["status"] = status
    await send(hook)
    assert (await me_of(me))["plan"] == "free"


async def test_a_failed_renewal_runs_from_when_it_failed(sign_up, client_for, shop):
    me, hook = await sign_up(), client_for()
    shop.subscribe((await me_of(me))["id"], status="past_due")
    await send(hook)
    got = (await me.get("/billing")).json()
    assert got["state"] == "past_due"
    left = datetime.fromisoformat(got["date"]) - datetime.now(UTC)
    assert timedelta(days=2, hours=23) < left <= timedelta(days=3)


async def test_cancel_and_change_of_mind(sign_up, client_for, shop):
    me, hook = await sign_up(), client_for()
    sub = shop.subscribe((await me_of(me))["id"])
    await send(hook)
    got = (await me.post("/billing/cancel")).json()
    assert got["state"] == "ending"
    assert int(datetime.fromisoformat(got["date"]).timestamp()) == NOW + MONTH
    assert (await me_of(me))["plan"] == "pro"
    assert (await me.post("/billing/keep")).json()["state"] == "active"
    # Cancelled from Stripe's dashboard, which sets a date and not the flag.
    sub["cancel_at"] = NOW + 86400
    await send(hook)
    assert (await me.get("/billing")).json()["state"] == "ending"
    assert (await me.post("/billing/keep")).json()["state"] == "active"
    assert shop.calls[-1][2] == {"cancel_at": ""}


async def test_the_billing_page_uses_our_configuration(sign_up, client_for, shop):
    me = await sign_up()
    shop.subscribe((await me_of(me))["id"])
    await send(client_for())
    reply = (await me.post("/billing/portal")).json()
    assert reply["url"].startswith("https://billing.stripe.com/")
    assert shop.calls[-1][2] == {
        "customer": "cus_1",
        "return_url": "http://localhost:3000/settings",
        "configuration": "bpc_ours",
    }


async def test_a_returning_customer_keeps_their_record(sign_up, client_for, shop):
    me, hook = await sign_up(), client_for()
    sub = shop.subscribe((await me_of(me))["id"])
    await send(hook)
    sub["status"] = "canceled"
    await send(hook)
    await me.post("/billing/checkout", json={"interval": "month"})
    sent = shop.calls[-1][2]
    assert sent["customer"] == "cus_1"
    assert "customer_email" not in sent


class TestDeletingTheAccount:
    async def test_it_cancels_even_a_paused_subscription(self, sign_up, client_for, shop):
        me = await sign_up()
        sub = shop.subscribe((await me_of(me))["id"], status="unpaid")
        await send(client_for())
        gone = await me.post("/account/delete", json={"confirm": "correct-horse"})
        assert gone.status_code == 204
        assert sub["status"] == "canceled"

    async def test_one_that_already_ended_does_not_block_it(self, sign_up, client_for, shop):
        """Its last webhook never reached us, so we still think it is live."""
        me = await sign_up()
        sub = shop.subscribe((await me_of(me))["id"])
        await send(client_for())
        sub["status"] = "canceled"
        gone = await me.post("/account/delete", json={"confirm": "correct-horse"})
        assert gone.status_code == 204


async def test_changing_provider_leaves_old_customers_where_they_are(
    sign_up, client_for, shop, monkeypatch
):
    for name, value in {
        "paddle_api_key": "pdl_sdbx_apikey_x",
        "paddle_client_token": "test_x",
        "paddle_webhook_secret": "p",
        "paddle_product_id": "pro_1",
        "billing_provider": "paddle",
    }.items():
        monkeypatch.setattr(settings, name, value)

    async def paddle_call(method, path, body=None):
        assert path == "/transactions", "only new purchases go to Paddle"
        return {"id": "txn_1"}

    monkeypatch.setattr(paddle, "_call", paddle_call)
    old, new, hook = await sign_up(), await sign_up(), client_for()
    shop.subscribe((await me_of(old))["id"])
    await send(hook)
    assert (await me_of(old))["plan"] == "pro"
    assert (await old.post("/billing/cancel")).json()["state"] == "ending"
    assert shop.calls[-1][0] == "POST"
    started = (await new.post("/billing/checkout", json={"interval": "month"})).json()
    assert started["paddle"]["transaction_id"] == "txn_1"


def test_tax_is_looked_after_unless_told_otherwise():
    assert Settings(_env_file=None).stripe_tax == "managed"


def test_nested_form_encoding():
    assert stripe._form({"a": {"b": [1, {"c": True}]}, "lookup_keys": ["x", "y"], "d": ""}) == [
        ("a[b][0]", "1"),
        ("a[b][1][c]", "true"),
        ("lookup_keys[0]", "x"),
        ("lookup_keys[1]", "y"),
        ("d", ""),
    ]


def test_signature_rules(monkeypatch):
    monkeypatch.setattr(settings, "stripe_webhook_secret", "s")

    def sign(secret, ts=1000, body=b"{}"):
        return hmac.new(secret.encode(), f"{ts}.".encode() + body, hashlib.sha256).hexdigest()

    def valid(header, body=b"{}", now=1001):
        return stripe.signature_is_valid(header, body, now=now)

    good, old = sign("s"), sign("previous")
    assert valid(f"t=1000,v1={good}")
    assert valid(f"t=1000,v1={old},v1={good},v0=x")
    assert not valid(f"t=1000,v0={good}")
    assert not valid(f"t=1000,v1={good}", body=b"{ }")
    assert not valid(f"t=1000,v1={good}", now=5000)
    for junk in ("", "t=1000", f"v1={good}", "t=x,v1=y", "t=1000,v1=é"):
        assert not valid(junk), junk


async def test_setup_makes_what_is_missing_and_nothing_twice(monkeypatch):
    made: dict[str, list] = {
        "products": [],
        "prices": [],
        "configurations": [],
        "webhook_endpoints": [],
    }

    async def call(method, path, params=None):
        kind = path.split("/")[-1] if path.split("/")[-1] in made else "products"
        if path == f"/v1/products/{stripe.PRODUCT}":
            if not made["products"]:
                raise PaymentError("No such product", code="resource_missing")
            return made["products"][0]
        if method == "GET":
            return {"data": [item for item in made[kind] if item.get("live", True)]}
        item = {**params, "id": f"{kind}_{len(made[kind])}", "secret": "whsec_new"}
        if kind == "prices":
            # Taking over a lookup key removes it from the old price.
            made["prices"] = [p for p in made["prices"] if p["lookup_key"] != params["lookup_key"]]
        made[kind].append(item)
        return item

    monkeypatch.setattr(stripe, "_call", call)
    wanted = {
        "yearly": 6000,
        "currency": "USD",
        "webhook_url": "https://x.example/api/billing/webhook/stripe",
    }
    done, secret = await stripe.setup(monthly=700, **wanted)
    assert secret == "whsec_new"
    assert all("made" in line for line in done)
    done, secret = await stripe.setup(monthly=700, **wanted)
    assert secret is None
    assert all("already there" in line for line in done)
    done, _ = await stripe.setup(monthly=900, **wanted)
    assert [line for line in done if "replaced" in line] == ["Price for a month: replaced"]
    assert len(made["products"]) == len(made["webhook_endpoints"]) == 1
