"""Outbound email.

Two backends. "console" writes the message to the server log and sends
nothing, which is what runs when no provider is configured. "sendgrid"
delivers for real.

Deliberately narrow: everything above this module calls `send_password_reset`
and never learns which backend ran, or whether delivery worked. Adding a
provider means one more `_send_*` function and a branch in `_deliver`.
"""

from __future__ import annotations

import logging
from urllib.parse import quote

import httpx

from app.config import settings

logger = logging.getLogger("app.mail")

_SENDGRID_ENDPOINT = "https://api.sendgrid.com/v3/mail/send"


def reset_url(token: str) -> str:
    """The link that goes in the email.

    The token rides in the query string, which means it lands in browser
    history. That is the accepted cost of a one-click reset; it is mitigated by
    a short TTL and by burning the token on first use.
    """
    return f"{settings.app_base_url.rstrip('/')}/reset-password?token={quote(token)}"


async def send_password_reset(*, to: str, name: str, token: str) -> None:
    """Deliver a reset link.

    Never raises. Callers run this after the response has gone out and cannot
    react to a failure anyway — a bounced email must not turn into a 500 that
    tells the caller this address exists.
    """
    url = reset_url(token)
    try:
        await _deliver(
            to=to,
            subject="Reset your Invoice Generator password",
            text=_reset_text(name=name, url=url),
            html=_reset_html(name=name, url=url),
        )
    except Exception:
        logger.exception("Password reset email to %s failed", to)


async def _deliver(*, to: str, subject: str, text: str, html: str) -> None:
    backend = settings.resolved_mail_backend

    if backend == "sendgrid":
        # A missing key or sender is a deployment mistake, not a reason to drop
        # the mail silently — log it and fall back so the link is at least
        # recoverable from the log.
        missing = [
            n
            for n, v in (
                ("SENDGRID_API_KEY", settings.sendgrid_api_key),
                ("DEFAULT_FROM_EMAIL", settings.default_from_email),
            )
            if not v
        ]
        if missing:
            logger.error(
                "MAIL_BACKEND=sendgrid but %s not set; falling back to console.",
                " and ".join(missing),
            )
            _console(to=to, subject=subject, body=text)
            return
        await _send_sendgrid(to=to, subject=subject, text=text, html=html)
        return

    if backend != "console":
        logger.error("Unknown MAIL_BACKEND %r; falling back to console.", backend)
    _console(to=to, subject=subject, body=text)


async def _send_sendgrid(*, to: str, subject: str, text: str, html: str) -> None:
    payload = {
        "personalizations": [{"to": [{"email": to}]}],
        "from": {
            "email": settings.default_from_email,
            "name": settings.default_from_name,
        },
        "subject": subject,
        # Plain text must come first — SendGrid treats the last part as the
        # preferred one, and a client that can't render HTML needs the text.
        "content": [
            {"type": "text/plain", "value": text},
            {"type": "text/html", "value": html},
        ],
    }

    async with httpx.AsyncClient(timeout=settings.mail_timeout_seconds) as client:
        response = await client.post(
            _SENDGRID_ENDPOINT,
            json=payload,
            headers={"Authorization": f"Bearer {settings.sendgrid_api_key}"},
        )

    if response.status_code == 202:
        logger.info("Sent password reset to %s", to)
        return

    # SendGrid puts the actual reason in the body — "from address does not
    # match a verified Sender Identity" is by far the most common, and the
    # status code alone doesn't say it. Never log the key.
    logger.error(
        "SendGrid refused the message to %s: HTTP %s %s",
        to,
        response.status_code,
        response.text[:500],
    )
    response.raise_for_status()


def _reset_text(*, name: str, url: str) -> str:
    greeting = f"Hi {name}," if name else "Hi,"
    return (
        f"{greeting}\n\n"
        "Someone asked to reset the password on your Invoice Generator "
        "account. Open this link to choose a new one:\n\n"
        f"    {url}\n\n"
        f"The link works once and expires in {settings.reset_token_ttl_minutes} "
        "minutes.\n\n"
        "If this wasn't you, ignore this email — your password stays as it is."
    )


def _reset_html(*, name: str, url: str) -> str:
    greeting = f"Hi {_escape(name)}," if name else "Hi,"
    safe_url = _escape(url)
    return f"""\
<div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;
            font-size:15px;line-height:1.6;color:#1a1a1a;max-width:520px">
  <p>{greeting}</p>
  <p>Someone asked to reset the password on your Invoice Generator account.
     Choose a new one here:</p>
  <p style="margin:28px 0">
    <a href="{safe_url}"
       style="background:#111113;color:#fff;text-decoration:none;
              padding:12px 22px;border-radius:8px;display:inline-block;
              font-weight:600">Set a new password</a>
  </p>
  <p style="color:#666;font-size:13px">
    The link works once and expires in {settings.reset_token_ttl_minutes} minutes.
    If this wasn't you, ignore this email — your password stays as it is.
  </p>
  <p style="color:#999;font-size:12px;word-break:break-all">
    Button not working? Paste this into your browser:<br>{safe_url}
  </p>
</div>"""


def _escape(value: str) -> str:
    """Escape for HTML. The name comes from user input and lands in an email
    body, which is a document someone else's client will render."""
    return (
        value.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
    )


def _console(*, to: str, subject: str, body: str) -> None:
    logger.warning(
        "EMAIL NOT SENT (MAIL_BACKEND=console). Intended recipient: %s\n"
        "Subject: %s\n%s",
        to,
        subject,
        body,
    )
