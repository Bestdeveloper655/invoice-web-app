"""Tests for outbound email.

No network: the Resend call is intercepted and the payload inspected. What
matters here is that a misconfiguration is loud rather than silent, and that
user-controlled text can't break out of the HTML body.
"""

from __future__ import annotations

import logging

import httpx
import pytest

from app.config import settings
from app.services import mailer


@pytest.fixture
def mail_settings(monkeypatch):
    """Point the mailer at Resend with throwaway credentials."""
    monkeypatch.setattr(settings, "mail_backend", "", raising=False)
    monkeypatch.setattr(settings, "resend_api_key", "re_test-key", raising=False)
    monkeypatch.setattr(
        settings, "default_from_email", "no-reply@example.com", raising=False
    )
    monkeypatch.setattr(settings, "app_base_url", "https://invoices.example.com")
    return settings


@pytest.fixture
def captured(monkeypatch):
    """Capture the request the mailer would send, and reply 202."""
    sent: list[httpx.Request] = []

    class FakeClient:
        def __init__(self, **kwargs):
            self.kwargs = kwargs

        async def __aenter__(self):
            return self

        async def __aexit__(self, *exc):
            return False

        async def post(self, url, *, json, headers):
            request = httpx.Request("POST", url, json=json, headers=headers)
            sent.append(request)
            return httpx.Response(200, request=request, json={"id": "x"})

    monkeypatch.setattr(mailer.httpx, "AsyncClient", FakeClient)
    return sent


class TestBackendSelection:
    def test_credentials_alone_switch_on_resend(self, mail_settings):
        """The two Resend variables are all that should be needed — having to
        also remember MAIL_BACKEND is how mail silently stays off."""
        assert settings.resolved_mail_backend == "resend"

    def test_explicit_console_wins_over_credentials(self, mail_settings, monkeypatch):
        """Staging needs a way to keep real mail off the wire with a real key."""
        monkeypatch.setattr(settings, "mail_backend", "console", raising=False)
        assert settings.resolved_mail_backend == "console"

    def test_missing_key_falls_back_to_console(self, mail_settings, monkeypatch):
        monkeypatch.setattr(settings, "resend_api_key", "", raising=False)
        assert settings.resolved_mail_backend == "console"


@pytest.mark.asyncio
class TestResendPayload:
    async def test_posts_a_well_formed_message(self, mail_settings, captured):
        await mailer.send_password_reset(to="user@example.com", name="Ali", token="tok")

        assert len(captured) == 1
        request = captured[0]
        assert str(request.url) == mailer._RESEND_ENDPOINT
        assert request.headers["authorization"] == "Bearer re_test-key"
        # Without one Resend answers 403.
        assert request.headers["user-agent"] == "invoice-app/1.0"

        import json

        body = json.loads(request.content)
        assert body["to"] == ["user@example.com"]
        assert body["from"] == '"AI Invoice Generator" <no-reply@example.com>'
        assert "attachments" not in body and "reply_to" not in body

    async def test_both_parts_carry_the_link(self, mail_settings, captured):
        await mailer.send_password_reset(to="u@example.com", name="Ali", token="tok123")

        import json

        body = json.loads(captured[0].content)
        expected = "https://invoices.example.com/reset-password?token=tok123"
        assert expected in body["text"]
        assert expected in body["html"]

    async def test_a_name_cannot_inject_html(self, mail_settings, captured):
        """The name is user input and lands in a document someone else's mail
        client renders."""
        await mailer.send_password_reset(
            to="u@example.com", name="<script>alert(1)</script>", token="tok"
        )

        import json

        html = json.loads(captured[0].content)["html"]
        assert "<script>" not in html
        assert "&lt;script&gt;" in html

    async def test_a_token_is_url_encoded(self, mail_settings, captured):
        """token_urlsafe won't produce these, but the link must survive if the
        token scheme ever changes."""
        assert "a%2Bb%26c" in mailer.reset_url("a+b&c")

    async def test_an_invoice_carries_its_pdf_and_reply_address(
        self, mail_settings, captured
    ):
        import base64
        import json

        await mailer.send_invoice(
            to="client@example.com",
            reply_to="owner@example.com",
            sender_name="Acme",
            kind="invoice",
            number="INV-1",
            amount="USD 10.00",
            due=None,
            share_token="t",
            pdf=b"%PDF-1",
        )
        body = json.loads(captured[0].content)
        assert body["reply_to"] == "owner@example.com"
        [attachment] = body["attachments"]
        assert attachment["filename"] == "INV-1.pdf"
        assert base64.b64decode(attachment["content"]) == b"%PDF-1"

    async def test_the_sender_name_cannot_change_the_address(
        self, mail_settings, captured, monkeypatch
    ):
        import json

        name = 'Acme" <evil@example.com>, x'
        monkeypatch.setattr(settings, "default_from_name", name)
        await mailer.send_password_reset(to="u@example.com", name="A", token="t")
        sent = json.loads(captured[0].content)["from"]
        assert sent == '"Acme <evil@example.com>, x" <no-reply@example.com>'

    async def test_delivery_failure_never_raises(self, mail_settings, monkeypatch):
        """The caller sends this after the response has gone out and cannot act
        on a failure — raising would only produce an unhandled task error."""

        class ExplodingClient:
            def __init__(self, **kwargs): ...
            async def __aenter__(self):
                return self

            async def __aexit__(self, *exc):
                return False

            async def post(self, *a, **k):
                raise httpx.ConnectError("no route to host")

        monkeypatch.setattr(mailer.httpx, "AsyncClient", ExplodingClient)
        await mailer.send_password_reset(to="u@example.com", name="Ali", token="t")

    async def test_rejection_is_logged_with_the_reason(
        self, mail_settings, monkeypatch, caplog
    ):
        """An unverified sender is the most common failure and the status code
        alone doesn't say so — the body has to reach the log."""

        class RefusingClient:
            def __init__(self, **kwargs): ...
            async def __aenter__(self):
                return self

            async def __aexit__(self, *exc):
                return False

            async def post(self, url, *, json, headers):
                request = httpx.Request("POST", url)
                return httpx.Response(
                    403,
                    request=request,
                    json={"errors": [{"message": "does not match a verified Sender"}]},
                )

        monkeypatch.setattr(mailer.httpx, "AsyncClient", RefusingClient)
        with caplog.at_level(logging.ERROR, logger="app.mail"):
            await mailer.send_password_reset(to="u@example.com", name="A", token="t")

        assert "verified Sender" in caplog.text

    async def test_the_api_key_never_reaches_the_log(
        self, mail_settings, monkeypatch, caplog
    ):
        class RefusingClient:
            def __init__(self, **kwargs): ...
            async def __aenter__(self):
                return self

            async def __aexit__(self, *exc):
                return False

            async def post(self, url, *, json, headers):
                return httpx.Response(401, request=httpx.Request("POST", url))

        monkeypatch.setattr(mailer.httpx, "AsyncClient", RefusingClient)
        with caplog.at_level(logging.DEBUG):
            await mailer.send_password_reset(to="u@example.com", name="A", token="t")

        assert "re_test-key" not in caplog.text


@pytest.mark.asyncio
async def test_console_backend_logs_the_link_and_sends_nothing(monkeypatch, caplog):
    monkeypatch.setattr(settings, "mail_backend", "console", raising=False)
    monkeypatch.setattr(settings, "app_base_url", "http://localhost:3000")

    def explode(**kwargs):  # pragma: no cover - must never run
        raise AssertionError("console backend must not open a connection")

    monkeypatch.setattr(mailer.httpx, "AsyncClient", explode)

    with caplog.at_level(logging.WARNING, logger="app.mail"):
        await mailer.send_password_reset(to="u@example.com", name="Ali", token="tok")

    assert "EMAIL NOT SENT" in caplog.text
    assert "http://localhost:3000/reset-password?token=tok" in caplog.text
