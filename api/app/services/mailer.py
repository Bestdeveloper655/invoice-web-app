"""Outbound email.

Two backends. "console" writes the message to the server log and sends
nothing, which is what runs when no provider is configured. "sendgrid"
delivers for real.

Two kinds of message with opposite needs. A password reset never reports
whether it worked, because that would reveal which addresses have accounts. An
invoice must report it, because the sender is waiting to hear whether their
customer was billed.
"""

from __future__ import annotations

import base64
import logging
from urllib.parse import quote

import httpx

from app.config import settings

logger = logging.getLogger("app.mail")

_SENDGRID_ENDPOINT = "https://api.sendgrid.com/v3/mail/send"


class MailError(RuntimeError):
    """The provider would not take the message."""


class MailNotConfigured(MailError):
    """No provider, so nothing can be delivered."""


def share_url(share_token: str) -> str:
    return f"{settings.app_base_url.rstrip('/')}/i/{share_token}"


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


async def send_invoice(
    *,
    to: str,
    reply_to: str,
    sender_name: str,
    kind: str,
    number: str,
    amount: str,
    due: str | None,
    share_token: str,
    pdf: bytes,
) -> None:
    """Email an invoice to a customer. Raises MailError if it did not go out."""
    if settings.resolved_mail_backend != "sendgrid":
        raise MailNotConfigured("no mail provider is configured")

    url = share_url(share_token)
    due_text = f", due {due}" if due else ""
    name = " ".join(sender_name.split())
    text = (
        f"{name} sent you {kind} {number} for {amount}{due_text}.\n\n"
        f"The {kind} is attached as a PDF. You can also view it online:\n\n"
        f"    {url}\n\n"
        f"Questions about this {kind}? Reply to this email to reach {name}."
    )
    html = f"""\
<div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;
            font-size:15px;line-height:1.6;color:#1a1a1a;max-width:520px">
  <p>{_escape(name)} sent you {kind} <strong>{_escape(number)}</strong> for
     <strong>{_escape(amount)}</strong>{_escape(due_text)}.</p>
  <p>The {kind} is attached as a PDF. You can also view it online:</p>
  <p style="margin:28px 0">
    <a href="{_escape(url)}"
       style="background:#111113;color:#fff;text-decoration:none;
              padding:12px 22px;border-radius:8px;display:inline-block;
              font-weight:600">View {kind}</a>
  </p>
  <p style="color:#666;font-size:13px">
    Questions about this {kind}? Reply to this email to reach {_escape(name)}.
  </p>
</div>"""
    try:
        await _send_sendgrid(
            to=to,
            subject=f"{kind.capitalize()} {number} from {name}",
            text=text,
            html=html,
            reply_to=reply_to,
            attachment=(f"{number}.pdf", pdf),
        )
    except httpx.HTTPError as exc:
        raise MailError(str(exc)) from exc


async def send_team_invite(*, to: str, owner_name: str, url: str) -> None:
    """Email a team invitation. Raises MailError if it did not go out."""
    if settings.resolved_mail_backend != "sendgrid":
        raise MailNotConfigured("no mail provider is configured")

    name = " ".join(owner_name.split())
    note = (
        f"The link works for {settings.team_invite_ttl_days} days. If you weren't "
        "expecting this, ignore this email and nothing will happen."
    )
    try:
        await _send_sendgrid(
            to=to,
            subject=f"{name} invited you to their invoicing team",
            text=(
                f"{name} invited you to work on their invoices with them.\n\n"
                f"Accept the invitation:\n\n    {url}\n\n{note}"
            ),
            html=f"""\
<div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;
            font-size:15px;line-height:1.6;color:#1a1a1a;max-width:520px">
  <p>{_escape(name)} invited you to work on their invoices with them.</p>
  <p style="margin:28px 0">
    <a href="{_escape(url)}"
       style="background:#111113;color:#fff;text-decoration:none;
              padding:12px 22px;border-radius:8px;display:inline-block;
              font-weight:600">Accept the invitation</a>
  </p>
  <p style="color:#666;font-size:13px">{_escape(note)}</p>
</div>""",
        )
    except httpx.HTTPError as exc:
        raise MailError(str(exc)) from exc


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


async def _send_sendgrid(
    *,
    to: str,
    subject: str,
    text: str,
    html: str,
    reply_to: str | None = None,
    attachment: tuple[str, bytes] | None = None,
) -> None:
    payload: dict = {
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
    if reply_to:
        payload["reply_to"] = {"email": reply_to}
    if attachment:
        filename, data = attachment
        payload["attachments"] = [
            {
                "content": base64.b64encode(data).decode(),
                "filename": filename,
                "type": "application/pdf",
                "disposition": "attachment",
            }
        ]

    async with httpx.AsyncClient(timeout=settings.mail_timeout_seconds) as client:
        response = await client.post(
            _SENDGRID_ENDPOINT,
            json=payload,
            headers={"Authorization": f"Bearer {settings.sendgrid_api_key}"},
        )

    if response.status_code == 202:
        logger.info("Sent %r to %s", subject, to)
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
