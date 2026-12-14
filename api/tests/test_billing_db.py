"""Buying, keeping and losing Pro, against a real database, through Paddle.

Paddle itself is replaced. The rules are the same for Stripe, whose own differences
are in test_stripe_db.py."""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import json
import time
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from pydantic import ValidationError
from sqlalchemy import select

from app import db
from app.config import Settings, settings
from app.models import Event, Subscription, User
from app.routers import billing as routes
from app.services import paddle
from app.services.payments import PaymentError
from tests.conftest import set_user

NOW = datetime.now(UTC).replace(microsecond=0)
MONTH = timedelta(days=30)


@pytest.fixture
def shop(monkeypatch):
    """Pro on sale, with a pretend Paddle. Returns the calls made to it."""
    for name, value in {
        "paddle_api_key": "pdl_sdbx_apikey_x",
        "paddle_client_token": "test_x",
        "paddle_webhook_secret": "pdl_ntfset_secret",
        "paddle_product_id": "pro_1",
        "paddle_price_monthly": "pri_month",
        "paddle_price_yearly": "pri_year",
    }.items():
        monkeypatch.setattr(settings, name, value)
    monkeypatch.setattr(routes, "_prices", (0.0, None))
    calls: list[tuple[str, str, dict | None]] = []

    async def call(method, path, body=None):
        calls.append((method, path, body))
        if path == "/transactions":
            return {"id": "txn_1"}
        if path.startswith("/prices/"):
            amount = "700" if path.endswith("pri_month") else "6000"
            return {
                "unit_price": {"amount": amount, "currency_code": "USD"},
                "tax_mode": "account_setting",
            }
        if path.endswith("/portal-sessions"):
            return {"urls": {"general": {"overview": "https://portal.example/x"}}}
        async with db.session_factory()() as session:
            row = await session.scalar(
                select(Subscription).where(
                    Subscription.provider_sub_id == path.split("/")[2]
                )
            )
            entity = {**row.raw_payload, "updated_at": (NOW + MONTH).isoformat()}
        if method == "GET":
            return entity
        if body == {"effective_from": "immediately"}:
            return {**entity, "status": "canceled", "current_billing_period": None}
        if body == {"effective_from": "next_billing_period"}:
            end = entity["current_billing_period"]["ends_at"]
            return {**entity, "scheduled_change": {"action": "cancel", "effective_at": end}}
        assert body == {"scheduled_change": None}
        return {**entity, "scheduled_change": None}

    monkeypatch.setattr(paddle, "_call", call)
    return calls


def subscription(user_id, **overrides) -> dict:
    return {
        "id": "sub_1",
        "status": "active",
        "customer_id": "ctm_1",
        "custom_data": {"user_id": str(user_id)},
        "items": [{"price": {"id": "pri_month", "product_id": "pro_1"}}],
        "billing_cycle": {"interval": "month", "frequency": 1},
        "current_billing_period": {
            "starts_at": NOW.isoformat(),
            "ends_at": (NOW + MONTH).isoformat(),
        },
        "scheduled_change": None,
        **overrides,
    }


async def send(client, entity, *, at=NOW, kind="subscription.updated", secret=None):
    """Deliver a webhook the way Paddle does, signature included."""
    body = json.dumps(
        {"event_type": kind, "occurred_at": at.isoformat(), "data": entity}
    ).encode()
    ts = str(int(time.time()))
    key = (secret or settings.paddle_webhook_secret).encode()
    h1 = hmac.new(key, ts.encode() + b":" + body, hashlib.sha256).hexdigest()
    return await client.post(
        "/billing/webhook/paddle",
        content=body,
        headers={"Paddle-Signature": f"ts={ts};h1={h1}"},
    )


async def plan(client) -> str:
    return (await client.get("/auth/me")).json()["plan"]


async def my_id(client) -> str:
    return (await client.get("/auth/me")).json()["id"]


async def row_of(user_id) -> User:
    async with db.session_factory()() as session:
        return await session.get(User, uuid.UUID(user_id))


class TestBuying:
    async def test_the_checkout_is_tied_to_the_account_by_the_server(
        self, sign_up, shop
    ):
        me = await sign_up()
        reply = await me.post("/billing/checkout", json={"interval": "year"})
        assert reply.json() == {
            "url": None,
            "paddle": {
                "transaction_id": "txn_1",
                "client_token": "test_x",
                "sandbox": True,
            },
        }
        assert shop[-1] == (
            "POST",
            "/transactions",
            {
                "items": [{"price_id": "pri_year", "quantity": 1}],
                "custom_data": {"user_id": await my_id(me)},
            },
        )
        # Opening a checkout is not paying.
        assert await plan(me) == "free"

    async def test_paying_turns_pro_on(self, sign_up, client_for, shop):
        me = await sign_up()
        entity = subscription(await my_id(me))
        created = await send(client_for(), entity, kind="subscription.created")
        assert created.status_code == 200
        assert await plan(me) == "pro"
        got = (await me.get("/billing")).json()
        assert (got["state"], got["interval"]) == ("active", "month")
        again = await me.post("/billing/checkout", json={"interval": "month"})
        assert again.status_code == 409

    async def test_prices_come_from_paddle_and_are_remembered(self, client_for, shop):
        guest = client_for()
        for _ in range(3):
            got = (await guest.get("/billing/plans")).json()
        assert got["prices"]["month"] == {
            "amount_minor": 700,
            "currency": "USD",
            "tax": "may_be_added",
        }
        assert got["prices"]["year"]["amount_minor"] == 6000
        assert got["limits"]["free_history"] == 3
        assert len(shop) == 2

    async def test_when_pro_is_not_for_sale(self, sign_up):
        me = await sign_up()
        assert (await me.get("/billing/plans")).json()["prices"] is None
        assert (await me.get("/billing")).json()["for_sale"] is False
        assert (
            await me.post("/billing/checkout", json={"interval": "month"})
        ).status_code == 503
        for name in ("stripe", "paddle"):
            reply = await me.post(f"/billing/webhook/{name}", content=b"{}")
            assert reply.status_code == 503
        assert (await me.post("/billing/webhook/other", content=b"{}")).status_code == 422


class TestWebhooks:
    async def test_a_forged_one_is_refused(self, sign_up, client_for, shop):
        me = await sign_up()
        entity = subscription(await my_id(me))
        assert (await send(client_for(), entity, secret="guess")).status_code == 400
        unsigned = await client_for().post("/billing/webhook/paddle", json={"data": entity})
        assert unsigned.status_code == 400
        assert await plan(me) == "free"

    async def test_late_and_repeated_events_change_nothing(
        self, sign_up, client_for, shop
    ):
        me, paddle_ = await sign_up(), client_for()
        entity = subscription(await my_id(me))
        ended = {**entity, "status": "canceled", "current_billing_period": None}
        await send(paddle_, ended, at=NOW + timedelta(minutes=5))
        # The earlier event turns up afterwards.
        assert (await send(paddle_, entity, at=NOW)).status_code == 200
        assert await plan(me) == "free"
        await send(paddle_, ended, at=NOW + timedelta(minutes=5))
        assert await plan(me) == "free"

    async def test_events_arriving_together_make_one_subscription(
        self, sign_up, client_for, shop
    ):
        me, paddle_ = await sign_up(), client_for()
        entity = subscription(await my_id(me))
        replies = await asyncio.gather(*(send(paddle_, entity) for _ in range(6)))
        assert {r.status_code for r in replies} == {200}
        async with db.session_factory()() as session:
            assert len(list(await session.scalars(select(Subscription)))) == 1
            events = await session.scalars(select(Event).where(Event.name == "upgraded"))
            assert len(list(events)) == 1
        assert await plan(me) == "pro"

    async def test_another_product_is_not_pro(self, sign_up, client_for, shop):
        """The checkout token is public, so anyone can buy anything the Paddle
        account sells with an account id attached."""
        me = await sign_up()
        cheap = [{"price": {"id": "pri_x", "product_id": "pro_cheap"}}]
        entity = subscription(await my_id(me), items=cheap)
        assert (await send(client_for(), entity)).status_code == 200
        assert await plan(me) == "free"

    async def test_an_old_price_of_the_same_product_still_counts(
        self, sign_up, client_for, shop
    ):
        me = await sign_up()
        old = [{"price": {"id": "pri_2025", "product_id": "pro_1"}}]
        await send(client_for(), subscription(await my_id(me), items=old))
        assert await plan(me) == "pro"

    @pytest.mark.parametrize("data", [None, {}, {"user_id": "x"}, {"user_id": str(uuid.uuid4())}])
    async def test_a_payment_for_nobody_is_kept_and_reported(
        self, client_for, database, shop, data, caplog
    ):
        entity = subscription("", custom_data=data)
        assert (await send(client_for(), entity)).status_code == 200
        assert "belongs to no account" in caplog.text


class TestLosingPro:
    async def test_a_failed_payment_has_three_days_grace(self, sign_up, client_for, shop):
        """Paddle has already moved on to the next period by then, so its end
        date is a month of Pro nobody has paid for."""
        me, paddle_ = await sign_up(), client_for()
        user_id = await my_id(me)
        late = subscription(user_id, status="past_due")
        await send(paddle_, late, at=NOW - timedelta(days=2))
        assert await plan(me) == "pro"
        got = (await me.get("/billing")).json()
        assert got["state"] == "past_due"
        assert datetime.fromisoformat(got["date"]) == NOW + timedelta(days=1)

        # Another failed attempt doesn't restart the clock.
        await send(paddle_, late, at=NOW)
        assert (await row_of(user_id)).paid_until == NOW - timedelta(days=2)

        # Paying does.
        await send(paddle_, subscription(user_id), at=NOW + timedelta(minutes=1))
        assert (await me.get("/billing")).json()["state"] == "active"

    async def test_grace_runs_out(self, sign_up, client_for, shop):
        me = await sign_up()
        late = subscription(await my_id(me), status="past_due")
        await send(client_for(), late, at=NOW - timedelta(days=4))
        assert await plan(me) == "free"

    @pytest.mark.parametrize("status", ["canceled", "paused"])
    async def test_ended_means_free_at_once(self, sign_up, client_for, shop, status):
        me, paddle_ = await sign_up(), client_for()
        entity = subscription(await my_id(me))
        await send(paddle_, entity)
        ended = {**entity, "status": status, "current_billing_period": None}
        await send(paddle_, ended, at=NOW + timedelta(minutes=1))
        assert await plan(me) == "free"

    async def test_a_gift_and_a_subscription_do_not_affect_each_other(
        self, sign_up, client_for, shop
    ):
        me, paddle_ = await sign_up(pro=True), client_for()
        entity = subscription(await my_id(me))
        await send(paddle_, entity)
        ended = {**entity, "status": "canceled", "current_billing_period": None}
        await send(paddle_, ended, at=NOW + timedelta(minutes=1))
        assert await plan(me) == "pro"
        assert (await me.get("/billing")).json()["state"] == "granted"

        await send(paddle_, entity, at=NOW + timedelta(minutes=2))
        await set_user(me.email, plan="free")
        assert await plan(me) == "pro"


class TestManaging:
    async def test_cancel_keeps_what_was_paid_for_and_can_be_undone(
        self, sign_up, client_for, shop
    ):
        me = await sign_up()
        await send(client_for(), subscription(await my_id(me)))
        got = (await me.post("/billing/cancel")).json()
        assert got["state"] == "ending"
        assert datetime.fromisoformat(got["date"]) == NOW + MONTH
        assert await plan(me) == "pro"
        assert (await me.post("/billing/keep")).json()["state"] == "active"

    async def test_cancelling_an_unpaid_plan_stops_it_now(
        self, sign_up, client_for, shop
    ):
        me = await sign_up()
        await send(client_for(), subscription(await my_id(me), status="past_due"))
        assert (await me.post("/billing/cancel")).json()["state"] == "none"
        assert shop[-1][2] == {"effective_from": "immediately"}

    async def test_nothing_changes_when_paddle_refuses(
        self, sign_up, client_for, shop, monkeypatch
    ):
        me = await sign_up()
        await send(client_for(), subscription(await my_id(me)))

        async def refuse(*args, **kwargs):
            raise PaymentError("no", code="subscription_locked_renewal")

        monkeypatch.setattr(paddle, "_call", refuse)
        reply = await me.post("/billing/cancel")
        assert reply.status_code == 409
        assert "renewing" in reply.json()["detail"]
        assert (await me.get("/billing")).json()["state"] == "active"
        # Nor may the account go while its subscription can't be stopped.
        gone = await me.post("/account/delete", json={"confirm": "correct-horse"})
        assert gone.status_code == 502
        assert (await me.get("/auth/me")).status_code == 200

    async def test_deleting_the_account_stops_the_billing(
        self, sign_up, client_for, shop
    ):
        me = await sign_up()
        await send(client_for(), subscription(await my_id(me)))
        gone = await me.post("/account/delete", json={"confirm": "correct-horse"})
        assert gone.status_code == 204
        assert shop[-1][1:] == (
            "/subscriptions/sub_1/cancel",
            {"effective_from": "immediately"},
        )

    async def test_the_billing_page_never_opens_someone_elses(
        self, sign_up, client_for, shop
    ):
        """Paddle groups purchases by the email typed at checkout, unproven. Two
        accounts under one customer means one of them typed the other's."""
        victim, thief, paddle_ = await sign_up(), await sign_up(), client_for()
        assert (await victim.post("/billing/portal")).status_code == 404
        await send(paddle_, subscription(await my_id(victim)))
        assert (await victim.post("/billing/portal")).json() == {
            "url": "https://portal.example/x"
        }
        await send(paddle_, subscription(await my_id(thief), id="sub_2"))
        before = len(shop)
        assert (await thief.post("/billing/portal")).status_code == 409
        assert len(shop) == before
        # Still so after the victim's account is gone.
        await victim.post("/account/delete", json={"confirm": "correct-horse"})
        assert (await thief.post("/billing/portal")).status_code == 409

    async def test_team_members_leave_it_to_the_owner(self, sign_up, shop):
        owner, member = await sign_up(pro=True), await sign_up()
        link = (
            await owner.post("/team/invites", json={"email": member.email})
        ).json()["url"]
        await member.post("/team/join", json={"token": link.split("token=")[1]})
        assert (await member.get("/billing")).status_code == 403
        assert (
            await member.post("/billing/checkout", json={"interval": "month"})
        ).status_code == 403

    async def test_admins_see_who_pays(self, sign_up, client_for, shop):
        admin, buyer = await sign_up(admin=True, pro=True), await sign_up()
        await send(client_for(), subscription(await my_id(buyer)))
        stats = (await admin.get("/admin/stats")).json()
        assert (stats["pro_users"], stats["paying_users"]) == (2, 1)
        [found] = (
            await admin.get("/admin/users", params={"q": buyer.email})
        ).json()["items"]
        assert (found["plan"], found["is_pro"], found["subscription"]) == (
            "free",
            True,
            "active",
        )


class TestSignature:
    def header(self, body: bytes, ts: int, secret="s") -> str:
        key = secret.encode()
        return hmac.new(key, f"{ts}:".encode() + body, hashlib.sha256).hexdigest()

    def test_what_is_accepted(self, monkeypatch):
        monkeypatch.setattr(settings, "paddle_webhook_secret", "s")
        good = self.header(b"{}", 1000)
        old = self.header(b"{}", 1000, secret="previous")

        def valid(header, body=b"{}", now=1001):
            return paddle.signature_is_valid(header, body, now=now)

        assert valid(f"ts=1000;h1={good}")
        # Two signatures while the secret is being replaced, in either order.
        assert valid(f"ts=1000;h1={old};h1={good}")
        assert valid(f"ts=1000;h1={good};h1={old}")

        assert not valid(f"ts=1000;h1={good}", body=b"{ }")
        assert not valid(f"ts=1001;h1={good}")
        assert not valid(f"ts=1000;h1={good}", now=1000 + 3600)
        for junk in ("", "ts=1000", f"h1={good}", "ts=x;h1=y", "ts=1000;h1=é", "ts=²;h1=a"):
            assert not valid(junk), junk


class TestSettings:
    complete = {
        "paddle_api_key": "pdl_live_apikey_x",
        "paddle_client_token": "live_x",
        "paddle_webhook_secret": "s",
        "paddle_product_id": "pro_1",
        "paddle_price_monthly": "pri_1",
        "paddle_price_yearly": "pri_2",
    }

    def test_all_or_nothing(self):
        assert Settings(_env_file=None).selling_with is None
        assert Settings(_env_file=None, **self.complete).selling_with == "paddle"
        with pytest.raises(ValidationError, match="PADDLE_WEBHOOK_SECRET"):
            Settings(_env_file=None, **{**self.complete, "paddle_webhook_secret": ""})

    def test_sandbox_and_live_cannot_be_mixed(self):
        assert not Settings(_env_file=None, **self.complete).paddle_sandbox
        with pytest.raises(ValidationError, match="sandbox"):
            Settings(_env_file=None, **{**self.complete, "paddle_client_token": "test_x"})

    def test_a_stripe_key_alone_is_not_for_sale(self):
        """Enough to run the setup command, not enough to hear about payments."""
        only_key = Settings(_env_file=None, stripe_secret_key="sk_test_x")
        assert only_key.selling_with is None

    def test_with_both_you_have_to_choose(self):
        both = {
            **self.complete,
            "stripe_secret_key": "sk_test_x",
            "stripe_webhook_secret": "whsec_x",
        }
        with pytest.raises(ValidationError, match="BILLING_PROVIDER"):
            Settings(_env_file=None, **both)
        chosen = Settings(_env_file=None, billing_provider="stripe", **both)
        assert chosen.selling_with == "stripe"
        assert chosen.paddle_configured
        with pytest.raises(ValidationError, match="isn't set up"):
            Settings(_env_file=None, billing_provider="stripe", **self.complete)
