"""Recurring invoices.

A schedule copies a source invoice every week, month, quarter or year. Two
things here are easy to get wrong:

* **Dates are counted from the first, not from the previous run.** Adding a
  month at a time turns the 31st into the 28th in February and leaves it there.
* **Nobody is billed twice.** The new invoice and the schedule's next date are
  written in one transaction, on a locked row. If the server stops part-way,
  neither happened; if two servers look at once, one skips. Emailing comes after
  that commit, so a crash can cost an email but never send a second invoice.
"""

from __future__ import annotations

import asyncio
import calendar
import logging
import uuid
from datetime import UTC, date, datetime, timedelta

from playwright.async_api import Browser
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.config import settings
from app.db import session_factory
from app.models import Invoice, RecurringSchedule, User
from app.schemas.invoice import Style
from app.services import invoices as store
from app.services.delivery import EmailLimitReached, email_document
from app.services.mailer import MailError
from app.services.plans import allowed_style

logger = logging.getLogger(__name__)

_MONTHS = {"monthly": 1, "quarterly": 3, "yearly": 12}


def occurrence(starts_on: date, frequency: str, n: int) -> date:
    """The date of run number `n`, counting the first as 0."""
    if frequency == "weekly":
        return starts_on + timedelta(weeks=n)
    months = starts_on.month - 1 + n * _MONTHS[frequency]
    year, month = starts_on.year + months // 12, months % 12 + 1
    last_day = calendar.monthrange(year, month)[1]
    return date(year, month, min(starts_on.day, last_day))


def today() -> date:
    return datetime.now(UTC).date()


def restart(schedule: RecurringSchedule, *, starts_on: date) -> None:
    """Count from a new first date."""
    schedule.starts_on = schedule.next_run_at = starts_on
    schedule.runs = 0


def skip_missed(schedule: RecurringSchedule) -> None:
    """Move past dates that went by while paused, so that resuming doesn't send
    a customer several months of invoices at once."""
    while schedule.next_run_at < today():
        schedule.runs += 1
        schedule.next_run_at = occurrence(
            schedule.starts_on, schedule.frequency, schedule.runs
        )


async def run_due(browser: Browser) -> int:
    """Make every invoice that is due. Returns how many were made."""
    made = 0
    failed: set[uuid.UUID] = set()
    while True:
        async with session_factory()() as session:
            schedule = await session.scalar(
                select(RecurringSchedule)
                .where(
                    RecurringSchedule.active.is_(True),
                    RecurringSchedule.next_run_at <= today(),
                    RecurringSchedule.id.not_in(failed),
                )
                .order_by(RecurringSchedule.next_run_at)
                .limit(1)
                .with_for_update(skip_locked=True)
            )
            if schedule is None:
                return made
            schedule_id = schedule.id
            try:
                row = await _run(session, schedule)
            except Exception:
                # Leave it due, so it is tried again next time, and carry on
                # with everyone else's.
                logger.exception("Recurring schedule %s failed", schedule_id)
                await session.rollback()
                failed.add(schedule_id)
                continue
            if row is None:
                continue
            made += 1
            await _email(session, browser, schedule, row)


async def _run(session: AsyncSession, schedule: RecurringSchedule) -> Invoice | None:
    account = await session.get(User, schedule.user_id, with_for_update=True)
    assert account is not None  # the schedule would have gone with it
    if not account.is_pro:
        schedule.active = False
        schedule.last_error = "Paused because Pro ended."
        await session.commit()
        return None

    source = await session.scalar(
        select(Invoice)
        .where(Invoice.id == schedule.source_invoice_id)
        .options(selectinload(Invoice.items), selectinload(Invoice.logo))
    )
    assert source is not None  # likewise

    invoice = store.to_schema(source)
    issued = schedule.next_run_at
    if source.issue_date and source.due_date:
        # The same time to pay as the original.
        invoice.due_date = issued + (source.due_date - source.issue_date)
    else:
        invoice.due_date = None
    invoice.issue_date = issued
    invoice.amount_paid_minor = 0
    invoice.number = await store.next_number(session, account, invoice.type)

    row = Invoice(user_id=account.id)
    await store.write(
        session,
        account,
        row,
        invoice,
        page_size=source.page_size,
        style=allowed_style(account, Style(**(source.style or {}))),
        client_id=source.client_id,
    )
    session.add(row)

    schedule.runs += 1
    schedule.last_run_at = issued
    schedule.next_run_at = occurrence(
        schedule.starts_on, schedule.frequency, schedule.runs
    )
    schedule.last_error = None
    await session.commit()
    return row


async def _email(
    session: AsyncSession, browser: Browser, schedule: RecurringSchedule, row: Invoice
) -> None:
    if not schedule.email_to:
        return
    account = await session.get(User, schedule.user_id)
    assert account is not None
    try:
        await email_document(
            session,
            browser,
            account,
            row,
            to=schedule.email_to,
            reply_to=account.email,
        )
    except (EmailLimitReached, MailError) as exc:
        reason = (
            str(exc) if isinstance(exc, EmailLimitReached) else "The email didn't go out."
        )
        schedule.last_error = (
            f"{row.number} was made but not sent. {reason} Send it from your history."
        )
        await session.commit()
    except Exception:
        logger.exception("Emailing recurring invoice %s failed", row.id)


async def run_forever(browser: Browser) -> None:
    """Check on a timer for as long as the server is up."""
    while True:
        try:
            made = await run_due(browser)
            if made:
                logger.info("Made %d recurring invoices", made)
        except Exception:
            logger.exception("Checking recurring invoices failed")
        await asyncio.sleep(settings.recurring_poll_minutes * 60)
