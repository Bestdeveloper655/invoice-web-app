"""Operator commands.

    python -m app.cli list-admins
    python -m app.cli make-admin you@example.com
    python -m app.cli revoke-admin them@example.com
    python -m app.cli purge
    python -m app.cli run-recurring
    python -m app.cli setup-stripe --monthly 7 --yearly 60

Admin rights are granted here rather than over HTTP on purpose. The first
admin has to come from somewhere, and every web-facing way of minting one —
a signup flag, a shared secret, "the first account registered wins" — is a
door that stays open afterwards. Running a command on the server proves
database access, which an attacker with the API alone does not have.

Once a first admin exists, promoting others belongs in the admin dashboard,
behind `current_admin`.
"""

from __future__ import annotations

import argparse
import asyncio
import sys
from datetime import UTC, datetime, timedelta
from decimal import Decimal, InvalidOperation

from playwright.async_api import async_playwright
from sqlalchemy import delete, select

from app.config import settings
from app.db import dispose_engine, session_factory
from app.models import (
    Event,
    LoginAttempt,
    PasswordResetToken,
    RateEvent,
    TeamInvite,
    User,
)
from app.services import stripe
from app.services.money import to_minor
from app.services.payments import PaymentError
from app.services.recurring import run_due


async def _set_admin(email: str, *, admin: bool) -> int:
    email = email.strip().lower()
    async with session_factory()() as session:
        user = await session.scalar(select(User).where(User.email == email))
        if user is None:
            print(f"No account with email {email!r}.", file=sys.stderr)
            print("They need to sign up first, then run this again.", file=sys.stderr)
            return 1

        if user.is_admin == admin:
            print(f"{email} is already {'an admin' if admin else 'not an admin'}.")
            return 0

        user.is_admin = admin
        await session.commit()
        print(f"{email} is {'now an admin' if admin else 'no longer an admin'}.")
        return 0


async def _list_admins() -> int:
    async with session_factory()() as session:
        admins = (
            await session.scalars(
                select(User).where(User.is_admin.is_(True)).order_by(User.created_at)
            )
        ).all()

    if not admins:
        print("No admins yet. Grant the first with:")
        print("    python -m app.cli make-admin you@example.com")
        return 0

    for user in admins:
        print(f"{user.email:<40} {user.name or '(no name)'}")
    return 0


async def _purge() -> int:
    """Delete rows that only mattered for a while. Safe to run on a schedule."""
    now = datetime.now(UTC)
    async with session_factory()() as session:
        removed = 0
        for model, age in (
            (LoginAttempt, timedelta(days=1)),
            (RateEvent, timedelta(days=1)),
            (PasswordResetToken, timedelta(days=7)),
            (TeamInvite, timedelta(days=30)),
            (Event, timedelta(days=400)),
        ):
            result = await session.execute(
                delete(model).where(model.created_at < now - age)
            )
            removed += result.rowcount
        await session.commit()
    print(f"Removed {removed} old rows.")
    return 0


async def _run_recurring() -> int:
    """Make the recurring invoices that are due, then exit. For cron, when the
    server's own timer is turned off with RECURRING_POLL_MINUTES=0."""
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(args=["--no-sandbox"])
        made = await run_due(browser)
        await browser.close()
    print(f"Made {made} recurring invoices.")
    return 0


async def _setup_stripe(args: argparse.Namespace) -> int:
    key = settings.stripe_secret_key
    if not key:
        print("STRIPE_SECRET_KEY is not set in api/.env.", file=sys.stderr)
        return 2
    live = "_live_" in key
    if live and not args.live:
        print(
            "That is a live key, for real money. Add --live if you mean it, or use "
            "a test key.",
            file=sys.stderr,
        )
        return 2
    try:
        amounts = [
            to_minor(Decimal(amount), args.currency)
            for amount in (args.monthly, args.yearly)
        ]
    except InvalidOperation:
        print("Prices must be numbers, such as 7 or 7.50.", file=sys.stderr)
        return 2
    if min(amounts) <= 0:
        print("Prices must be more than zero.", file=sys.stderr)
        return 2

    try:
        done, secret = await stripe.setup(
            monthly=amounts[0],
            yearly=amounts[1],
            currency=args.currency,
            webhook_url=args.webhook_url,
        )
    except PaymentError as exc:
        print(f"Stripe said: {exc}", file=sys.stderr)
        return 1
    print(f"{'LIVE' if live else 'Test'} account:")
    for line in done:
        print(f"  {line}")
    if secret:
        print("\nAdd this to the server's settings. Stripe won't show it again:")
        print(f"  STRIPE_WEBHOOK_SECRET={secret}")
    return 0


async def _run(args: argparse.Namespace) -> int:
    if args.command == "setup-stripe":
        return await _setup_stripe(args)
    if not settings.database_configured:
        print("DATABASE_URL is not set — check api/.env.", file=sys.stderr)
        return 2
    try:
        if args.command == "list-admins":
            return await _list_admins()
        if args.command == "purge":
            return await _purge()
        if args.command == "run-recurring":
            return await _run_recurring()
        return await _set_admin(args.email, admin=args.command == "make-admin")
    finally:
        # Without this asyncio complains about the connection pool at exit.
        await dispose_engine()


def main() -> int:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    sub = parser.add_subparsers(dest="command", required=True)

    for name, help_text in (
        ("make-admin", "Grant admin rights to an existing account"),
        ("revoke-admin", "Remove admin rights from an account"),
    ):
        p = sub.add_parser(name, help=help_text)
        p.add_argument("email")

    sub.add_parser("list-admins", help="Show every account with admin rights")

    p = sub.add_parser(
        "setup-stripe", help="Make the Pro product, prices and billing page in Stripe"
    )
    p.add_argument("--monthly", required=True, help="Price for a month, such as 7")
    p.add_argument("--yearly", required=True, help="Price for a year, such as 60")
    p.add_argument("--currency", default="USD")
    p.add_argument(
        "--webhook-url",
        help="Also tell Stripe where to report: https://YOUR-SITE/api/billing/webhook/stripe",
    )
    p.add_argument("--live", action="store_true", help="Allow a live key")

    sub.add_parser("run-recurring", help="Make the recurring invoices that are due")
    sub.add_parser("purge", help="Delete expired login attempts, limits and tokens")

    return asyncio.run(_run(parser.parse_args()))


if __name__ == "__main__":
    raise SystemExit(main())
