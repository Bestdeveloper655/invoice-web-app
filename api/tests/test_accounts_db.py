"""Saved invoices, clients, plans and accounts, against a real database."""

from __future__ import annotations

import asyncio
import json
import uuid
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import pytest
from sqlalchemy import func, select

from app import db
from app.config import settings
from app.models import AiUsageLog, User
from app.models import Client as ClientRow
from app.models import Invoice as InvoiceRow
from app.routers import google
from app.services import mailer
from app.services.ai import extract
from tests.conftest import invoice, reset_limits, set_user
from tests.test_ai_extract import raw

PNG = (
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4"
    "2mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
)


async def save(client, /, **overrides):
    response = await client.post("/invoices", json={"invoice": invoice(**overrides)})
    assert response.status_code == 201, response.text
    return response.json()


async def count(model) -> int:
    async with db.session_factory()() as session:
        return await session.scalar(select(func.count()).select_from(model))


class TestSavedInvoices:
    async def test_what_is_saved_comes_back_the_same(self, sign_up):
        me = await sign_up()
        sent = invoice(
            items=[{"description": "Cable", "quantity": "1.333", "rate_minor": 999}],
            discount={"type": "flat", "value": "250"},
            logo_data_uri=PNG,
            notes="Thanks",
            po_number="PO-778",
            ship_to="Warehouse 4\nLeeds",
        )
        created = (await me.post("/invoices", json={"invoice": sent})).json()
        got = (await me.get(f"/invoices/{created['id']}")).json()["invoice"]
        assert got["items"][0]["quantity"] == "1.333"
        assert got["discount"] == {"type": "flat", "value": "250"}
        assert got["logo_data_uri"] == PNG
        assert got["notes"] == "Thanks"
        assert got["po_number"] == "PO-778"
        assert got["ship_to"] == "Warehouse 4\nLeeds"

    async def test_a_large_flat_adjustment_fits(self, sign_up):
        """The column used to overflow just under $1,000,000."""
        me = await sign_up()
        saved = await save(me, tax={"type": "flat", "value": "500000000000"})
        assert saved["invoice"]["tax"]["value"] == "500000000000"

    async def test_another_user_cannot_reach_it(self, sign_up):
        owner, stranger = await sign_up(), await sign_up()
        path = f"/invoices/{(await save(owner))['id']}"
        body = {"invoice": invoice(number="STOLEN")}
        assert (await stranger.get(path)).status_code == 404
        assert (await stranger.put(path, json=body)).status_code == 404
        assert (await stranger.delete(path)).status_code == 404
        assert (await stranger.get(f"{path}/pdf")).status_code == 404
        assert (await stranger.post(f"{path}/duplicate")).status_code == 404
        assert (
            await stranger.post(f"{path}/email", json={"to": "a@example.com"})
        ).status_code == 404
        assert (
            await stranger.patch(f"{path}/status", json={"status": "paid"})
        ).status_code == 404
        assert (await owner.get(path)).json()["invoice"]["number"] == "INV-0001"

    async def test_signed_out_is_refused(self, client_for):
        guest = client_for()
        for path in ("/invoices", "/clients", "/account/export", "/admin/stats"):
            assert (await guest.get(path)).status_code == 401, path

    async def test_editing_replaces_the_lines(self, sign_up):
        me = await sign_up()
        saved = await save(me)
        lines = [
            {"description": "B", "quantity": "1", "rate_minor": 100},
            {"description": "A", "quantity": "1", "rate_minor": 200},
        ]
        response = await me.put(
            f"/invoices/{saved['id']}", json={"invoice": invoice(items=lines)}
        )
        assert response.status_code == 200, response.text
        got = (await me.get(f"/invoices/{saved['id']}")).json()["invoice"]["items"]
        assert [i["description"] for i in got] == ["B", "A"]

    async def test_two_invoices_cannot_share_a_number(self, sign_up):
        me = await sign_up()
        await save(me)
        again = await me.post("/invoices", json={"invoice": invoice()})
        assert again.status_code == 409
        assert "INV-0001" in again.json()["detail"]

    async def test_numbers_count_on_and_are_not_reused(self, sign_up):
        me = await sign_up()
        assert (await me.get("/invoices/next-number")).json()["number"] == "INV-0001"
        saved = await save(me, number="2026/009")
        assert (await me.get("/invoices/next-number")).json()["number"] == "2026/010"
        await me.delete(f"/invoices/{saved['id']}")
        assert (await me.get("/invoices/next-number")).json()["number"] == "2026/010"

    async def test_duplicate_is_a_fresh_unpaid_draft(self, sign_up):
        me = await sign_up()
        saved = await save(me, amount_paid_minor=5000)
        await me.patch(f"/invoices/{saved['id']}/status", json={"status": "paid"})
        copy = (await me.post(f"/invoices/{saved['id']}/duplicate")).json()
        assert copy["id"] != saved["id"]
        assert copy["status"] == "draft"
        assert copy["share_token"] != saved["share_token"]
        assert copy["invoice"]["number"] == "INV-0002"
        assert copy["invoice"]["amount_paid_minor"] == 0
        issued = datetime.fromisoformat(copy["invoice"]["issue_date"])
        due = datetime.fromisoformat(copy["invoice"]["due_date"])
        assert due - issued == timedelta(days=15)

    async def test_sent_and_past_due_reads_as_overdue(self, sign_up):
        me = await sign_up()
        saved = await save(me, due_date="2020-01-01")
        path = f"/invoices/{saved['id']}/status"
        assert saved["status"] == "draft"
        assert (await me.patch(path, json={"status": "sent"})).json()[
            "status"
        ] == "overdue"
        assert (await me.patch(path, json={"status": "paid"})).json()["status"] == "paid"

    async def test_changing_the_logo_leaves_old_invoices_alone(self, sign_up):
        me = await sign_up()
        saved = await save(me, logo_data_uri=PNG)
        assert (await me.get("/auth/me")).json()["logo_data_uri"] == PNG
        await me.patch("/auth/me", json={"logo_data_uri": None})
        assert (await me.get("/auth/me")).json()["logo_data_uri"] is None
        got = (await me.get(f"/invoices/{saved['id']}")).json()
        assert got["invoice"]["logo_data_uri"] == PNG

    async def test_search_matches_number_or_client(self, sign_up):
        me = await sign_up()
        await save(me, number="A-1", client={"name": "Zed 100%"})
        await save(me, number="B-2", client={"name": "Other"})

        async def find(q):
            found = (await me.get("/invoices", params={"q": q})).json()["items"]
            return [i["number"] for i in found]

        assert await find("zed") == ["A-1"]
        assert await find("b-") == ["B-2"]
        assert await find("%") == ["A-1"]  # a literal percent, not a wildcard


class TestPlans:
    async def test_free_reaches_only_the_latest_three(self, sign_up):
        me = await sign_up()
        first = await save(me, number="N-1")
        for n in range(2, 6):
            await save(me, number=f"N-{n}")
        listed = (await me.get("/invoices")).json()
        assert [i["number"] for i in listed["items"]] == ["N-5", "N-4", "N-3"]
        assert listed["hidden"] == 2
        assert (await me.get(f"/invoices/{first['id']}")).status_code == 404

        await set_user(me.email, plan="pro")
        listed = (await me.get("/invoices")).json()
        assert (len(listed["items"]), listed["hidden"]) == (5, 0)
        assert (await me.get(f"/invoices/{first['id']}")).status_code == 200

    @pytest.mark.parametrize("days_ago, plan", [(2, "pro"), (4, "free")])
    async def test_grace_period(self, sign_up, days_ago, plan):
        me = await sign_up(pro=True)
        expired = datetime.now(UTC) - timedelta(days=days_ago)
        await set_user(me.email, plan_expires_at=expired)
        assert (await me.get("/auth/me")).json()["plan"] == plan

    async def test_clients_are_pro_only(self, sign_up):
        free, pro = await sign_up(), await sign_up(pro=True)
        body = {"name": "Malik Traders", "email": "m@example.com"}
        assert (await free.get("/clients")).status_code == 403
        assert (await free.post("/clients", json=body)).status_code == 403
        assert (await pro.post("/clients", json=body)).status_code == 201

    async def test_styling_and_branding_follow_the_plan(
        self, sign_up, client_for, rendered
    ):
        style = {"template": "modern", "accent": "#ff0000", "font": "serif"}
        body = {"invoice": invoice(), "style": style}
        for client, template, branded in (
            (client_for(), "classic", True),
            (await sign_up(), "classic", True),
            (await sign_up(pro=True), "modern", False),
        ):
            assert (await client.post("/render", json=body)).status_code == 200
            assert rendered[-1].style.template == template
            assert rendered[-1].branded is branded


class TestClients:
    async def test_they_are_private_to_their_owner(self, sign_up):
        owner, stranger = await sign_up(pro=True), await sign_up(pro=True)
        made = (await owner.post("/clients", json={"name": "Malik"})).json()
        path = f"/clients/{made['id']}"
        assert (await stranger.get("/clients")).json() == []
        assert (await stranger.put(path, json={"name": "X"})).status_code == 404
        assert (await stranger.delete(path)).status_code == 404

        # Nor can their id be attached to someone else's invoice.
        body = {"invoice": invoice(), "client_id": made["id"]}
        saved = (await stranger.post("/invoices", json=body)).json()
        assert saved["client_id"] is None

    async def test_edit_duplicate_name_and_delete(self, sign_up):
        me = await sign_up(pro=True)
        a = (await me.post("/clients", json={"name": "A"})).json()
        await me.post("/clients", json={"name": "B"})
        assert (
            await me.put(f"/clients/{a['id']}", json={"name": "B"})
        ).status_code == 409
        assert (
            await me.put(f"/clients/{a['id']}", json={"name": "C", "phone": "1"})
        ).json()["phone"] == "1"
        assert (await me.post("/clients", json={"name": "  "})).status_code == 422
        assert (await me.delete(f"/clients/{a['id']}")).status_code == 204
        assert [c["name"] for c in (await me.get("/clients")).json()] == ["B"]


class TestSharing:
    async def test_a_link_shows_the_invoice_without_an_account(
        self, sign_up, client_for, rendered
    ):
        me, guest = await sign_up(), client_for()
        saved = await save(me)
        path = f"/share/{saved['share_token']}"
        seen = (await guest.get(path)).json()
        assert seen["totals"]["total_minor"] == 33000
        assert me.email not in str(seen)
        assert (await guest.get(f"{path}/pdf")).content == b"%PDF-fake"
        assert (await guest.get(f"/share/{uuid.uuid4()}")).status_code == 404

        await me.delete(f"/invoices/{saved['id']}")
        assert (await guest.get(path)).status_code == 404


class TestEmailing:
    @pytest.fixture
    def outbox(self, monkeypatch):
        sent = []

        async def fake(**kwargs):
            sent.append(kwargs)

        monkeypatch.setattr(settings, "mail_backend", "resend")
        monkeypatch.setattr(mailer, "_send_resend", fake)
        return sent

    async def test_it_attaches_the_pdf_and_marks_it_sent(self, sign_up, outbox):
        me = await sign_up()
        saved = await save(me, due_date="2999-01-01")
        response = await me.post(
            f"/invoices/{saved['id']}/email", json={"to": "client@example.com"}
        )
        assert response.json() == {"remaining": settings.free_emails_per_month - 1}
        [message] = outbox
        assert message["attachment"] == ("INV-0001.pdf", b"%PDF-fake")
        assert message["reply_to"] == me.email
        assert f"/i/{saved['share_token']}" in message["text"]
        assert "USD 330.00" in message["text"]
        assert (await me.get(f"/invoices/{saved['id']}")).json()["status"] == "sent"

    async def test_simultaneous_sends_cannot_pass_the_limit(self, sign_up, outbox):
        me = await sign_up()
        saved = await save(me)
        replies = await asyncio.gather(
            *(
                me.post(f"/invoices/{saved['id']}/email", json={"to": "c@example.com"})
                for _ in range(8)
            )
        )
        codes = sorted(r.status_code for r in replies)
        assert codes == [200] * 5 + [429] * 3
        assert len(outbox) == 5

    async def test_a_failed_send_is_reported_and_not_counted(self, sign_up, monkeypatch):
        me = await sign_up()
        saved = await save(me)
        path = f"/invoices/{saved['id']}/email"
        monkeypatch.setattr(settings, "mail_backend", "console")
        assert (await me.post(path, json={"to": "c@example.com"})).status_code == 503

        async def refuse(**kwargs):
            raise mailer.httpx.ConnectError("down")

        monkeypatch.setattr(settings, "mail_backend", "resend")
        monkeypatch.setattr(mailer, "_send_resend", refuse)
        for _ in range(settings.free_emails_per_month + 1):
            assert (await me.post(path, json={"to": "c@example.com"})).status_code == 502
        assert (await me.get(f"/invoices/{saved['id']}")).json()["status"] == "draft"


class TestAi:
    @pytest.fixture
    def model(self, monkeypatch):
        """A stand-in for Claude that returns queued replies."""
        replies: list = []

        class Messages:
            async def create(self, **kwargs):
                reply = replies.pop(0) if replies else "Kitchen sink repair"
                if isinstance(reply, Exception):
                    raise reply
                return SimpleNamespace(
                    stop_reason="end_turn",
                    content=[SimpleNamespace(type="text", text=reply)],
                    usage=SimpleNamespace(input_tokens=100, output_tokens=10),
                )

        monkeypatch.setattr(settings, "anthropic_api_key", "test")
        monkeypatch.setattr(
            extract, "_client", lambda: SimpleNamespace(messages=Messages())
        )
        return replies

    async def rewrite(self, client):
        return await client.post("/ai/rewrite", json={"text": "fixed sink"})

    async def read(self, client, model):
        model.append(json.dumps(raw()))
        return await client.post("/ai/extract", json={"text": "3 hours at 150"})

    async def test_free_gets_three_readings_ever(self, sign_up, model):
        me = await sign_up()
        left = [(await self.read(me, model)).json()["quota_remaining"] for _ in range(3)]
        assert left == [2, 1, 0]
        blocked = await self.read(me, model)
        assert blocked.status_code == 429
        assert "free AI invoice readings" in blocked.json()["detail"]
        status = (await me.get("/ai/status")).json()
        assert (status["quota"], status["quota_period"]) == (3, "lifetime")

    async def test_improve_does_not_use_up_free_readings(self, sign_up, model, monkeypatch):
        """The spec's taster is three readings. Tidying lines has its own allowance."""
        monkeypatch.setattr(settings, "ai_free_assist_monthly_quota", 2)
        me = await sign_up()
        left = [(await self.rewrite(me)).json()["quota_remaining"] for _ in range(2)]
        assert left == [1, 0]
        blocked = await self.rewrite(me)
        assert blocked.status_code == 429
        assert "Improve and reminder" in blocked.json()["detail"]
        status = (await me.get("/ai/status")).json()
        assert (status["quota_remaining"], status["assist_quota"]) == (3, 2)
        assert status["assist_remaining"] == 0
        assert (await self.read(me, model)).status_code == 200

    async def test_free_helpers_come_back_each_month(self, sign_up, model, monkeypatch):
        monkeypatch.setattr(settings, "ai_free_assist_monthly_quota", 1)
        me = await sign_up()
        assert (await self.rewrite(me)).status_code == 200
        async with db.session_factory()() as session:
            row = await session.scalar(select(AiUsageLog))
            row.created_at = datetime.now(UTC) - timedelta(days=40)
            await session.commit()
        assert (await me.get("/ai/status")).json()["assist_remaining"] == 1

    async def test_pro_has_one_allowance_for_everything(self, sign_up, model):
        me = await sign_up(pro=True)
        await self.rewrite(me)
        await self.read(me, model)
        status = (await me.get("/ai/status")).json()
        assert status["quota_remaining"] == status["assist_remaining"]
        assert status["quota_remaining"] == settings.ai_pro_monthly_quota - 2

    async def test_simultaneous_calls_cannot_pass_the_quota(self, sign_up, model, monkeypatch):
        monkeypatch.setattr(settings, "ai_free_assist_monthly_quota", 3)
        me = await sign_up()
        replies = await asyncio.gather(*(self.rewrite(me) for _ in range(5)))
        assert sorted(r.status_code for r in replies) == [200] * 3 + [429] * 2

    async def test_pro_is_limited_per_minute(self, sign_up, model):
        me = await sign_up(pro=True)
        codes = [(await self.rewrite(me)).status_code for _ in range(6)]
        assert codes == [200] * 5 + [429]

    async def test_a_bad_reply_is_retried_once_and_both_are_billed(
        self, sign_up, model
    ):
        me = await sign_up()
        model.extend(["not json", "still not json"])
        failed = await me.post("/ai/extract", json={"text": "3 days at 100"})
        assert failed.status_code == 502
        async with db.session_factory()() as session:
            row = await session.scalar(select(AiUsageLog))
        assert (row.input_tokens, row.succeeded) == (200, False)
        assert (await me.get("/ai/status")).json()["quota_remaining"] == 2

    async def test_our_outage_does_not_use_up_a_free_try(self, sign_up, model):
        me = await sign_up()
        request = extract.anthropic.APIConnectionError(
            request=mailer.httpx.Request("POST", "https://api.example.com")
        )
        model.append(request)
        assert (await self.rewrite(me)).status_code == 502
        status = (await me.get("/ai/status")).json()
        assert (status["quota_remaining"], status["assist_remaining"]) == (3, 20)

    async def test_a_file_must_be_what_it_claims(self, sign_up, model):
        me = await sign_up()
        files = {"file": ("x.pdf", b"MZ not a pdf", "application/pdf")}
        assert (await me.post("/ai/extract-file", files=files)).status_code == 415
        assert (await me.get("/ai/status")).json()["quota_remaining"] == 3


class TestAccount:
    async def test_export_has_everything_including_hidden_invoices(self, sign_up):
        me = await sign_up()
        for n in range(1, 6):
            await save(me, number=f"N-{n}")
        data = (await me.get("/account/export")).json()
        assert len(data["invoices"]) == 5
        assert data["account"]["email"] == me.email
        assert "password" not in str(data)

    async def test_delete_needs_the_password_and_removes_everything(self, sign_up):
        me = await sign_up(pro=True)
        other = await sign_up()
        await save(me, logo_data_uri=PNG)
        await save(other)
        await me.post("/clients", json={"name": "A"})
        assert (
            await me.post("/account/delete", json={"confirm": "wrong"})
        ).status_code == 403
        assert (
            await me.post("/account/delete", json={"confirm": "correct-horse"})
        ).status_code == 204
        assert (await me.get("/auth/me")).status_code == 401
        assert (await count(User), await count(InvoiceRow), await count(ClientRow)) == (
            1,
            1,
            0,
        )

    async def test_signups_from_one_address_are_limited(self, client_for, monkeypatch):
        monkeypatch.setattr(settings, "signup_max_per_ip_per_hour", 3)
        codes = [
            (
                await client_for().post(
                    "/auth/signup",
                    json={"email": f"u{n}@example.com", "password": "correct-horse"},
                )
            ).status_code
            for n in range(4)
        ]
        assert codes == [201, 201, 201, 429]


class TestAdmin:
    async def test_ordinary_users_are_refused(self, sign_up):
        me = await sign_up(pro=True)
        my_id = (await me.get("/auth/me")).json()["id"]
        assert (await me.get("/admin/stats")).status_code == 403
        assert (await me.get("/admin/users")).status_code == 403
        assert (
            await me.put(f"/admin/users/{my_id}/plan", json={"plan": "pro"})
        ).status_code == 403

    async def test_numbers_and_plan_changes(self, sign_up):
        admin, user = await sign_up(admin=True), await sign_up()
        await save(user)
        stats = (await admin.get("/admin/stats")).json()
        assert (stats["users"], stats["pro_users"], stats["invoices"]) == (2, 0, 1)
        [found] = (await admin.get("/admin/users", params={"q": user.email})).json()[
            "items"
        ]
        assert found["invoices"] == 1
        changed = await admin.put(
            f"/admin/users/{found['id']}/plan", json={"plan": "pro"}
        )
        assert changed.json()["is_pro"] is True
        assert (await user.get("/auth/me")).json()["plan"] == "pro"


class TestGoogle:
    @pytest.fixture
    def profile(self, monkeypatch):
        data = {"email": "G@Example.com", "email_verified": True, "name": "Gina"}

        async def fake(code):
            return data

        monkeypatch.setattr(settings, "google_client_id", "id")
        monkeypatch.setattr(settings, "google_client_secret", "secret")
        monkeypatch.setattr(google, "_fetch_profile", fake)
        return data

    async def finish(self, client):
        started = await client.get("/auth/google/start")
        state = started.headers["location"].split("state=")[1].split("&")[0]
        return await client.get(
            "/auth/google/callback", params={"code": "c", "state": state}
        )

    async def test_first_sign_in_creates_the_account(self, client_for, profile):
        client = client_for()
        assert "welcome=1" in (await self.finish(client)).headers["location"]
        me = (await client.get("/auth/me")).json()
        assert (me["email"], me["has_password"]) == ("g@example.com", False)

    async def test_a_callback_this_browser_did_not_start_is_refused(
        self, client_for, profile
    ):
        client = client_for()
        reply = await client.get(
            "/auth/google/callback", params={"code": "c", "state": "forged"}
        )
        assert "google=failed" in reply.headers["location"]
        assert (await client.get("/auth/me")).status_code == 401

    async def test_an_unverified_address_is_refused(self, client_for, profile):
        profile["email_verified"] = False
        client = client_for()
        assert "google=unverified" in (await self.finish(client)).headers["location"]
        assert (await client.get("/auth/me")).status_code == 401

    async def test_a_squatter_loses_access_when_the_owner_arrives(
        self, client_for, profile
    ):
        """Someone registers a victim's address with their own password, then
        the victim signs in with Google. The password must stop working."""
        squatter = client_for()
        body = {"email": "g@example.com", "password": "correct-horse"}
        await squatter.post("/auth/signup", json=body)
        # Old enough that the one-second slack on new sessions doesn't apply.
        await asyncio.sleep(2.1)
        await self.finish(client_for())
        assert (await squatter.get("/auth/me")).status_code == 401
        await reset_limits()
        assert (await squatter.post("/auth/login", json=body)).status_code == 401
