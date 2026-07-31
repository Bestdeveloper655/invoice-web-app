"""Tests for outbound email.

No network: the SendGrid call is intercepted and the payload inspected. What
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
    """Point the mailer at SendGrid with throwaway credentials."""
    monkeypatch.setattr(settings, "mail_backend", "", raising=False)
    monkeypatch.setattr(settings, "sendgrid_api_key", "SG.test-key", raising=False)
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
            return httpx.Response(202, request=request)

    monkeypatch.setattr(mailer.httpx, "AsyncClient", FakeClient)
    return sent


class TestBackendSelection:
    def test_credentials_alone_switch_on_sendgrid(self, mail_settings):
        """The two SendGrid variables are all that should be needed — having to
        also remember MAIL_BACKEND is how mail silently stays off."""
        assert settings.resolved_mail_backend == "sendgrid"

    def test_explicit_console_wins_over_credentials(self, mail_settings, monkeypatch):
        """Staging needs a way to keep real mail off the wire with a real key."""
        monkeypatch.setattr(settings, "mail_backend", "console", raising=False)
        assert settings.resolved_mail_backend == "console"

    def test_missing_key_falls_back_to_console(self, mail_settings, monkeypatch):
        monkeypatch.setattr(settings, "sendgrid_api_key", "", raising=False)
        assert settings.resolved_mail_backend == "console"


@pytest.mark.asyncio
class TestSendGridPayload:
    async def test_posts_a_well_formed_message(self, mail_settings, captured):
        await mailer.send_password_reset(to="user@example.com", name="Ali", token="tok")

        assert len(captured) == 1
        request = captured[0]
        assert str(request.url) == mailer._SENDGRID_ENDPOINT
        assert request.headers["authorization"] == "Bearer SG.test-key"

        import json

        body = json.loads(request.content)
        assert body["personalizations"][0]["to"] == [{"email": "user@example.com"}]
        assert body["from"]["email"] == "no-reply@example.com"
        # Plain text must come first; SendGrid treats the last part as preferred.
        assert [c["type"] for c in body["content"]] == ["text/plain", "text/html"]

    async def test_both_parts_carry_the_link(self, mail_settings, captured):
        await mailer.send_password_reset(to="u@example.com", name="Ali", token="tok123")

        import json

        body = json.loads(captured[0].content)
        expected = "https://invoices.example.com/reset-password?token=tok123"
        for part in body["content"]:
            assert expected in part["value"]

    async def test_a_name_cannot_inject_html(self, mail_settings, captured):
        """The name is user input and lands in a document someone else's mail
        client renders."""
        await mailer.send_password_reset(
            to="u@example.com", name="<script>alert(1)</script>", token="tok"
        )

        import json

        html = json.loads(captured[0].content)["content"][1]["value"]
        assert "<script>" not in html
        assert "&lt;script&gt;" in html

    async def test_a_token_is_url_encoded(self, mail_settings, captured):
        """token_urlsafe won't produce these, but the link must survive if the
        token scheme ever changes."""
        assert "a%2Bb%26c" in mailer.reset_url("a+b&c")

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

        assert "SG.test-key" not in caplog.text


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
