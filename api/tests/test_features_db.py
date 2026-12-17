"""Document types, recurring invoices, teams, the public API and reminders,
against a real database."""

from __future__ import annotations

import asyncio
import json
from datetime import UTC, date, datetime, timedelta
from types import SimpleNamespace

import pytest
from sqlalchemy import func, select, update

from app import db
from app.config import settings
from app.models import ApiKey, Event, InvoiceEmail, RecurringSchedule, TeamInvite
from app.models import Invoice as InvoiceRow
from app.services import mailer, recurring
from app.services.ai import extract
from tests.conftest import invoice, set_user
from tests.test_accounts_db import save

TODAY = datetime.now(UTC).date()


@pytest.fixture
def outbox(monkeypatch):
    sent = []

    async def fake(**kwargs):
        sent.append(kwargs)

    monkeypatch.setattr(settings, "mail_backend", "resend")
    monkeypatch.setattr(mailer, "_send_resend", fake)
    return sent


async def rows(model, *where):
    async with db.session_factory()() as session:
        return list(await session.scalars(select(model).where(*where)))


class TestDocumentTypes:
    async def test_each_type_has_its_own_numbers(self, sign_up):
        me = await sign_up()
        await save(me, number="INV-0007")
        await save(me, number="QUO-0003", type="quote")
        for kind, number in (
            ("invoice", "INV-0008"),
            ("quote", "QUO-0004"),
            ("credit_note", "CN-0001"),
            ("purchase_order", "PO-0001"),
        ):
            got = await me.get("/invoices/next-number", params={"type": kind})
            assert got.json()["number"] == number
        # The same number on a different type is not a clash.
        await save(me, number="INV-0007", type="quote")

    async def test_only_fitting_statuses_are_allowed(self, sign_up):
        me = await sign_up()
        quote = await save(me, type="quote", due_date="2020-01-01")
        path = f"/invoices/{quote['id']}/status"
        refused = await me.patch(path, json={"status": "paid"})
        assert refused.status_code == 400
        assert "quote" in refused.json()["detail"]
        sent = await me.patch(path, json={"status": "sent"})
        assert sent.json()["status"] == "expired"

    async def test_a_saved_document_cannot_change_type(self, sign_up):
        me = await sign_up()
        saved = await save(me)
        body = {"invoice": invoice(type="quote")}
        assert (await me.put(f"/invoices/{saved['id']}", json=body)).status_code == 400

    async def test_accepting_a_quote_makes_an_invoice(self, sign_up):
        me = await sign_up(pro=True)
        quote = await save(me, type="quote", number="Q-1", notes="Thanks")
        path = f"/invoices/{quote['id']}/convert"
        assert (await me.post(path, json={"type": "credit_note"})).status_code == 400
        made = (await me.post(path, json={"type": "invoice"})).json()
        assert made["invoice"]["type"] == "invoice"
        assert made["invoice"]["number"] == "INV-0001"
        assert made["invoice"]["due_date"] is None
        assert made["invoice"]["notes"] == "Thanks\n\nQuote Q-1"
        assert made["invoice"]["items"] == quote["invoice"]["items"]
        assert (await me.get(f"/invoices/{quote['id']}")).json()["status"] == "accepted"

    async def test_history_can_show_one_type(self, sign_up):
        me = await sign_up()
        await save(me)
        await save(me, type="quote", number="Q-1")
        listed = (await me.get("/invoices", params={"type": "quote"})).json()
        assert [(i["type"], i["number"]) for i in listed["items"]] == [("quote", "Q-1")]

    async def test_the_email_names_the_document(self, sign_up, outbox):
        me = await sign_up()
        quote = await save(me, type="quote", number="Q-1", amount_paid_minor=100)
        await me.post(f"/invoices/{quote['id']}/email", json={"to": "c@example.com"})
        assert outbox[0]["subject"] == "Quote Q-1 from Acme Studio"
        # A quote has nothing paid against it, so the whole total is stated.
        assert "USD 330.00" in outbox[0]["text"]
        assert "invoice" not in outbox[0]["text"].lower()


class TestRecurring:
    async def schedule(self, me, **values):
        saved = await save(me, issue_date="2026-01-10", due_date="2026-01-25")
        body = {
            "invoice_id": saved["id"],
            "frequency": "monthly",
            "starts_on": TODAY.isoformat(),
            **values,
        }
        response = await me.post("/recurring", json=body)
        assert response.status_code == 201, response.text
        return response.json()

    async def test_it_makes_one_invoice_and_moves_on(self, sign_up, outbox):
        me = await sign_up(pro=True)
        made = await self.schedule(me, email_to="client@example.com")
        assert await recurring.run_due(None) == 1
        assert await recurring.run_due(None) == 0

        listed = (await me.get("/invoices")).json()["items"]
        assert [i["number"] for i in listed] == ["INV-0002", "INV-0001"]
        assert listed[0]["issue_date"] == TODAY.isoformat()
        assert listed[0]["due_date"] == (TODAY + timedelta(days=15)).isoformat()
        assert listed[0]["status"] == "sent"
        assert [m["to"] for m in outbox] == ["client@example.com"]

        [after] = (await me.get("/recurring")).json()
        assert after["id"] == made["id"]
        assert after["last_run_at"] == TODAY.isoformat()
        assert after["next_run_at"] == recurring.occurrence(TODAY, "monthly", 1).isoformat()

    async def test_two_servers_checking_at_once_bill_once(self, sign_up, outbox):
        me = await sign_up(pro=True)
        await self.schedule(me, email_to="client@example.com")
        made = await asyncio.gather(*(recurring.run_due(None) for _ in range(4)))
        assert sum(made) == 1
        assert len(outbox) == 1
        assert len(await rows(InvoiceRow)) == 2

    async def test_a_future_start_waits(self, sign_up):
        me = await sign_up(pro=True)
        await self.schedule(me, starts_on=(TODAY + timedelta(days=1)).isoformat())
        assert await recurring.run_due(None) == 0

    async def test_an_email_that_fails_keeps_the_invoice(self, sign_up, monkeypatch):
        me = await sign_up(pro=True)
        monkeypatch.setattr(settings, "mail_backend", "console")
        await self.schedule(me, email_to="client@example.com")
        assert await recurring.run_due(None) == 1
        assert await recurring.run_due(None) == 0
        [after] = (await me.get("/recurring")).json()
        assert "INV-0002 was made but not sent" in after["last_error"]
        assert await rows(InvoiceEmail) == []

    async def test_it_pauses_when_pro_ends_and_resumes_without_a_backlog(self, sign_up):
        me = await sign_up(pro=True)
        made = await self.schedule(me, frequency="weekly")
        await set_user(me.email, plan="free")
        assert await recurring.run_due(None) == 0
        [row] = await rows(RecurringSchedule)
        assert row.active is False
        assert (await me.get("/recurring")).status_code == 403

        await set_user(me.email, plan="pro")
        async with db.session_factory()() as session:
            start = TODAY - timedelta(weeks=5)
            await session.execute(
                update(RecurringSchedule).values(starts_on=start, next_run_at=start, runs=0)
            )
            await session.commit()
        resumed = await me.patch(f"/recurring/{made['id']}", json={"active": True})
        assert resumed.json()["next_run_at"] == TODAY.isoformat()
        assert await recurring.run_due(None) == 1

    async def test_rules(self, sign_up):
        me, other = await sign_up(pro=True), await sign_up(pro=True)
        made = await self.schedule(me)
        path = f"/recurring/{made['id']}"
        again = {
            "invoice_id": made["invoice_id"],
            "frequency": "weekly",
            "starts_on": TODAY.isoformat(),
        }
        assert (await me.post("/recurring", json=again)).status_code == 409
        assert (await other.post("/recurring", json=again)).status_code == 404
        assert (await other.patch(path, json={"active": False})).status_code == 404
        assert (await other.delete(path)).status_code == 404
        quote = await save(me, type="quote", number="Q")
        assert (
            await me.post("/recurring", json={**again, "invoice_id": quote["id"]})
        ).status_code == 400
        past = {**again, "starts_on": "2020-01-01"}
        assert (await me.put(path, json=past)).status_code == 400
        assert (await me.delete(path)).status_code == 204


@pytest.mark.parametrize(
    "start, frequency, n, expected",
    [
        (date(2026, 1, 31), "monthly", 1, date(2026, 2, 28)),
        (date(2026, 1, 31), "monthly", 2, date(2026, 3, 31)),
        (date(2026, 11, 30), "quarterly", 1, date(2027, 2, 28)),
        (date(2028, 2, 29), "yearly", 1, date(2029, 2, 28)),
        (date(2028, 2, 29), "yearly", 4, date(2032, 2, 29)),
        (date(2026, 12, 28), "weekly", 1, date(2027, 1, 4)),
    ],
)
def test_dates_are_counted_from_the_first(start, frequency, n, expected):
    assert recurring.occurrence(start, frequency, n) == expected


class TestTeams:
    async def join(self, owner, member):
        made = await owner.post("/team/invites", json={"email": member.email})
        assert made.status_code == 201, made.text
        token = made.json()["url"].split("token=")[1]
        joined = await member.post("/team/join", json={"token": token})
        assert joined.status_code == 204, joined.text
        return token

    async def test_a_member_works_in_the_owners_account(self, sign_up, outbox):
        owner, member = await sign_up(pro=True), await sign_up()
        theirs = await save(owner, client={"name": "Shared client"})
        own = await save(member, number="MINE-1")
        token = await self.join(owner, member)
        assert outbox[0]["to"] == member.email

        me = (await member.get("/auth/me")).json()
        assert (me["plan"], me["team_owner"]) == ("pro", "Acme Studio")
        assert (await member.get(f"/invoices/{theirs['id']}")).status_code == 200
        assert (await member.get(f"/invoices/{own['id']}")).status_code == 404
        made = await save(member, number="TEAM-1")
        assert (await owner.get(f"/invoices/{made['id']}")).status_code == 200
        assert (await member.post("/clients", json={"name": "C"})).status_code == 201

        # An invitation works once.
        assert (await member.post("/team/join", json={"token": token})).status_code == 404

        # Leaving hands back exactly what they had.
        assert (await member.post("/team/leave")).status_code == 204
        assert (await member.get(f"/invoices/{theirs['id']}")).status_code == 404
        assert (await member.get(f"/invoices/{own['id']}")).status_code == 200
        assert (await member.get("/auth/me")).json()["plan"] == "free"

    async def test_a_member_cannot_run_the_account(self, sign_up):
        owner, member = await sign_up(pro=True), await sign_up()
        await self.join(owner, member)
        assert (
            await member.post("/team/invites", json={"email": "x@example.com"})
        ).status_code == 403
        assert (await member.get("/api-keys")).status_code == 403
        assert (
            await member.patch("/auth/me", json={"sender": {"name": "Hijack"}})
        ).status_code == 403
        assert (await member.patch("/auth/me", json={"name": "Me"})).status_code == 200
        # Deleting their own login must not touch the owner's data.
        await save(owner)
        gone = await member.post("/account/delete", json={"confirm": "correct-horse"})
        assert gone.status_code == 204
        assert (await owner.get("/invoices")).json()["total"] == 1

    async def test_removal_and_lapsed_pro_end_access(self, sign_up):
        owner, member = await sign_up(pro=True), await sign_up()
        saved = await save(owner)
        path = f"/invoices/{saved['id']}"
        await self.join(owner, member)
        await set_user(owner.email, plan="free")
        assert (await member.get(path)).status_code == 404
        await set_user(owner.email, plan="pro")
        assert (await member.get(path)).status_code == 200
        [listed] = (await owner.get("/team")).json()["members"]
        stranger = await sign_up(pro=True)
        assert (await stranger.delete(f"/team/members/{listed['id']}")).status_code == 404
        assert (await owner.delete(f"/team/members/{listed['id']}")).status_code == 204
        assert (await member.get(path)).status_code == 404

    async def test_an_invitation_is_for_one_person(self, sign_up):
        owner, stranger = await sign_up(pro=True), await sign_up()
        made = await owner.post("/team/invites", json={"email": "right@example.com"})
        token = made.json()["url"].split("token=")[1]
        assert made.json()["emailed"] is False
        info = (await stranger.get("/team/invite", params={"token": token})).json()
        assert info["email"] == "right@example.com"
        assert (
            await stranger.post("/team/join", json={"token": token})
        ).status_code == 403
        async with db.session_factory()() as session:
            await session.execute(
                update(TeamInvite).values(expires_at=datetime.now(UTC) - timedelta(1))
            )
            await session.commit()
        assert (
            await stranger.get("/team/invite", params={"token": token})
        ).status_code == 404

    async def test_seats_are_limited_even_when_invited_at_once(self, sign_up):
        owner, free = await sign_up(pro=True), await sign_up()
        assert (
            await free.post("/team/invites", json={"email": "x@example.com"})
        ).status_code == 403
        replies = await asyncio.gather(
            *(
                owner.post("/team/invites", json={"email": f"p{n}@example.com"})
                for n in range(8)
            )
        )
        assert sorted(r.status_code for r in replies) == [201] * 5 + [409] * 3


class TestPublicApi:
    async def test_a_key_makes_a_pdf_and_nothing_else(self, sign_up, client_for, rendered):
        me, outside = await sign_up(pro=True), client_for()
        made = (await me.post("/api-keys", json={"name": "Shop"})).json()
        auth = {"Authorization": f"Bearer {made['key']}"}
        body = {"invoice": invoice(), "style": {"template": "modern"}}
        got = await outside.post("/v1/pdf", json=body, headers=auth)
        assert got.content == b"%PDF-fake"
        assert (rendered[-1].style.template, rendered[-1].branded) == ("modern", False)
        # It is not a login.
        assert (await outside.get("/invoices", headers=auth)).status_code == 401
        # And a login is not a key.
        assert (await me.post("/v1/pdf", json=body)).status_code == 401

        [listed] = (await me.get("/api-keys")).json()
        assert "key" not in listed
        assert listed["last_used_at"] is not None
        [stored] = await rows(ApiKey)
        assert made["key"] not in (stored.key_hash, stored.prefix)

        other = await sign_up(pro=True)
        assert (await other.delete(f"/api-keys/{made['id']}")).status_code == 404
        await me.delete(f"/api-keys/{made['id']}")
        assert (
            await outside.post("/v1/pdf", json=body, headers=auth)
        ).status_code == 401

    async def test_it_stops_with_pro(self, sign_up, client_for):
        me = await sign_up()
        assert (await me.post("/api-keys", json={"name": "x"})).status_code == 403
        await set_user(me.email, plan="pro")
        key = (await me.post("/api-keys", json={"name": "x"})).json()["key"]
        await set_user(me.email, plan="free")
        reply = await client_for().post(
            "/v1/pdf",
            json={"invoice": invoice()},
            headers={"Authorization": f"Bearer {key}"},
        )
        assert reply.status_code == 403


class TestReminder:
    @pytest.fixture
    def asked(self, monkeypatch):
        seen = []

        class Messages:
            async def create(self, **kwargs):
                seen.append(json.loads(kwargs["messages"][0]["content"][0]["text"]))
                reply = json.dumps({"subject": "Invoice  due", "body": "Hi"})
                return SimpleNamespace(
                    stop_reason="end_turn",
                    content=[SimpleNamespace(type="text", text=reply)],
                    usage=SimpleNamespace(input_tokens=10, output_tokens=5),
                )

        monkeypatch.setattr(settings, "anthropic_api_key", "test")
        monkeypatch.setattr(
            extract, "_client", lambda: SimpleNamespace(messages=Messages())
        )
        return seen

    async def test_it_is_given_the_facts(self, sign_up, asked):
        me = await sign_up()
        due = (TODAY - timedelta(days=9)).isoformat()
        saved = await save(me, due_date=due, amount_paid_minor=3000, language="fr")
        body = {"invoice_id": saved["id"], "tone": "firm"}
        reply = (await me.post("/ai/reminder", json=body)).json()
        left = settings.ai_free_assist_monthly_quota - 1
        assert (reply["subject"], reply["quota_remaining"]) == ("Invoice due", left)
        [facts] = asked
        assert facts["amount_due"] == "USD 300.00"
        assert facts["timing"] == "9 days overdue"
        assert facts["language"].startswith("Français")

    async def test_not_for_paid_invoices_or_other_peoples(self, sign_up, asked):
        me, other = await sign_up(), await sign_up()
        saved = await save(me)
        body = {"invoice_id": saved["id"]}
        assert (await other.post("/ai/reminder", json=body)).status_code == 404
        await me.patch(f"/invoices/{saved['id']}/status", json={"status": "paid"})
        assert (await me.post("/ai/reminder", json=body)).status_code == 400
        assert asked == []


async def test_events_are_counted_for_the_dashboard(sign_up, client_for):
    admin = await sign_up(admin=True)
    saved = await save(admin)
    await admin.get(f"/invoices/{saved['id']}/pdf")
    await admin.post("/render", json={"invoice": invoice()})
    await client_for().post("/render", json={"invoice": invoice()})
    async with db.session_factory()() as session:
        assert await session.scalar(select(func.count()).select_from(Event)) == 5
    events = (await admin.get("/admin/stats")).json()["events_30d"]
    assert {e["name"]: (e["total"], e["guests"]) for e in events} == {
        "pdf_downloaded": (3, 1),
        "signup": (1, 0),
        "document_saved": (1, 0),
    }
