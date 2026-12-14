"""Making a saved document's PDF and emailing it."""

from __future__ import annotations

from playwright.async_api import Browser
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Invoice, InvoiceEmail, User
from app.pdf.renderer import render_pdf
from app.schemas.invoice import DocumentType, Style
from app.services import invoices as store
from app.services.ai.usage import month_start
from app.services.documents import name_of
from app.services.mailer import send_invoice
from app.services.money import format_amount
from app.services.plans import allowed_style, email_limit, is_branded


class EmailLimitReached(RuntimeError):
    pass


async def pdf_for(browser: Browser, account: User, row: Invoice) -> bytes:
    return await render_pdf(
        browser,
        store.to_schema(row),
        row.page_size,
        style=allowed_style(account, Style(**(row.style or {}))),
        branded=is_branded(account),
        totals=store.stored_totals(row),
    )


async def email_document(
    session: AsyncSession,
    browser: Browser,
    account: User,
    row: Invoice,
    *,
    to: str,
    reply_to: str,
) -> int:
    """Send it, mark a draft as sent, and return how many emails are left.

    Raises EmailLimitReached or MailError. Commits.
    """
    # Lock the user so two sends at once can't both take the last one left.
    await session.execute(
        select(User.id).where(User.id == account.id).with_for_update()
    )
    sent = await session.scalar(
        select(func.count())
        .select_from(InvoiceEmail)
        .where(
            InvoiceEmail.user_id == account.id,
            InvoiceEmail.created_at >= month_start(),
        )
    )
    remaining = email_limit(account) - (sent or 0)
    if remaining <= 0:
        raise EmailLimitReached(
            f"You've sent all {email_limit(account)} emails for this month. "
            "The limit resets on the 1st."
        )
    reservation = InvoiceEmail(user_id=account.id, invoice_id=row.id, recipient=to)
    session.add(reservation)
    await session.commit()

    kind = DocumentType(row.type)
    owed = row.total_minor
    if kind is DocumentType.INVOICE:
        owed -= row.amount_paid_minor
    try:
        pdf = await pdf_for(browser, account, row)
        await send_invoice(
            to=to,
            reply_to=reply_to,
            sender_name=row.sender.get("name") or account.name or account.email,
            kind=name_of(kind),
            number=row.number,
            amount=f"{row.currency} {format_amount(owed, row.currency)}",
            due=row.due_date.isoformat()
            if row.due_date and kind is DocumentType.INVOICE
            else None,
            share_token=str(row.share_token),
            pdf=pdf,
        )
    except Exception:
        # It never went out, so it doesn't count.
        await session.delete(reservation)
        await session.commit()
        raise

    if row.status == "draft":
        row.status = "sent"
    await session.commit()
    return remaining - 1
