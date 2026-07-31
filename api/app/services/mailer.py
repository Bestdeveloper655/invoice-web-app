"""Outbound email.

There is no email provider in this phase, so the default backend writes the
message to the server log and nothing leaves the machine. That is a real
limitation, not a stub to be forgotten: password reset works end to end for
anyone who can read the log, and not at all for a normal user.

Deliberately narrow so the seam stays honest — everything above this module
calls `send_password_reset` and never learns how, or whether, it was delivered.
Wiring a provider means adding one backend function and switching MAIL_BACKEND.
"""

from __future__ import annotations

import logging
from urllib.parse import quote

from app.config import settings

logger = logging.getLogger("app.mail")


def reset_url(token: str) -> str:
    """The link that goes in the email.

    The token rides in the query string, which means it lands in browser
    history. That is the accepted cost of a one-click reset; it is mitigated by
    a short TTL and by burning the token on first use.
    """
    return f"{settings.app_base_url.rstrip('/')}/reset-password?token={quote(token)}"


def send_password_reset(*, to: str, name: str, token: str) -> None:
    """Deliver a reset link. Never raises — see `send` in the router."""
    url = reset_url(token)
    subject = "Reset your Invoice Generator password"
    body = _password_reset_body(name=name, url=url)

    if settings.mail_backend == "console":
        _console(to=to, subject=subject, body=body)
        return

    # An unknown backend is a configuration mistake. Log loudly and fall back to
    # console rather than silently dropping the mail — a reset nobody receives
    # looks identical to one that was never requested.
    logger.error(
        "Unknown MAIL_BACKEND %r; falling back to console.", settings.mail_backend
    )
    _console(to=to, subject=subject, body=body)


def _password_reset_body(*, name: str, url: str) -> str:
    greeting = f"Hi {name}," if name else "Hi,"
    minutes = settings.reset_token_ttl_minutes
    return (
        f"{greeting}\n\n"
        "Someone asked to reset the password on your Invoice Generator "
        "account. Open this link to choose a new one:\n\n"
        f"    {url}\n\n"
        f"The link works once and expires in {minutes} minutes.\n\n"
        "If this wasn't you, ignore this email — your password stays as it is."
    )


def _console(*, to: str, subject: str, body: str) -> None:
    logger.warning(
        "EMAIL NOT SENT (MAIL_BACKEND=console). Intended recipient: %s\n"
        "Subject: %s\n%s",
        to,
        subject,
        body,
    )
