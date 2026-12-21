"""Saving, loading and numbering invoices."""

from __future__ import annotations

import hashlib
import re
import uuid
from datetime import UTC, datetime

from sqlalchemy import Select, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.config import settings
from app.models import Invoice as InvoiceRow
from app.models import InvoiceItem, Logo, User
from app.schemas.invoice import (
    Adjustment,
    DocumentType,
    Invoice,
    LineItem,
    Party,
    Style,
    Totals,
)
from app.schemas.saved import SavedInvoice
from app.services.documents import FIRST_NUMBER
from app.services.totals import compute

_TRAILING_DIGITS = re.compile(r"^(.*?)(\d{1,15})$", re.DOTALL)


def increment(number: str) -> str:
    """'INV-0009' -> 'INV-0010', '2026/7' -> '2026/8', 'ACME' -> 'ACME-2'.

    Counts on from whatever scheme the user already writes, so there is no
    number format to configure.
    """
    match = _TRAILING_DIGITS.match(number)
    if match is None:
        return f"{number[:78]}-2"
    prefix, digits = match.groups()
    return f"{prefix}{int(digits) + 1:0{len(digits)}d}"


async def next_number(session: AsyncSession, user: User, kind: DocumentType) -> str:
    """The next unused number after the last of this kind the user saved."""
    last = (user.last_numbers or {}).get(kind)
    candidate = increment(last) if last else FIRST_NUMBER[kind]
    taken = set(
        await session.scalars(
            select(InvoiceRow.number).where(
                InvoiceRow.user_id == user.id, InvoiceRow.type == kind
            )
        )
    )
    while candidate in taken:
        candidate = increment(candidate)
    return candidate


def visible_ids(user: User) -> Select:
    """The invoices this plan can open.

    Free accounts reach their most recent few. Older ones are kept, not
    deleted, and come back on upgrade.
    """
    query = (
        select(InvoiceRow.id)
        .where(InvoiceRow.user_id == user.id)
        .order_by(InvoiceRow.created_at.desc(), InvoiceRow.id)
    )
    return query if user.is_pro else query.limit(settings.free_history_limit)


async def load(
    session: AsyncSession, user: User, invoice_id: uuid.UUID
) -> InvoiceRow | None:
    return await session.scalar(
        select(InvoiceRow)
        .where(InvoiceRow.id == invoice_id, InvoiceRow.id.in_(visible_ids(user)))
        .options(selectinload(InvoiceRow.items), selectinload(InvoiceRow.logo))
    )


async def number_taken(
    session: AsyncSession,
    user: User,
    kind: DocumentType,
    number: str,
    *,
    except_id: uuid.UUID | None,
) -> bool:
    query = select(InvoiceRow.id).where(
        InvoiceRow.user_id == user.id,
        InvoiceRow.type == kind,
        InvoiceRow.number == number,
    )
    if except_id is not None:
        query = query.where(InvoiceRow.id != except_id)
    return await session.scalar(query.limit(1)) is not None


async def write(
    session: AsyncSession,
    user: User,
    row: InvoiceRow,
    invoice: Invoice,
    *,
    page_size: str,
    style: Style,
    client_id: uuid.UUID | None,
) -> None:
    """Copy an edited invoice onto its row, freezing the totals."""
    totals = compute(invoice)

    row.type = invoice.type.value
    row.language = invoice.language
    row.number = invoice.number
    row.currency = invoice.currency
    row.issue_date = invoice.issue_date
    row.due_date = invoice.due_date
    row.payment_terms = invoice.payment_terms
    row.po_number = invoice.po_number
    row.sender = invoice.sender.model_dump()
    row.client_snapshot = invoice.client.model_dump()
    row.ship_to = invoice.ship_to
    row.client_id = client_id
    row.tax_type = invoice.tax.type.value
    row.tax_value = invoice.tax.value
    row.discount_type = invoice.discount.type.value
    row.discount_value = invoice.discount.value
    row.subtotal_minor = totals.subtotal_minor
    row.discount_minor = totals.discount_minor
    row.tax_minor = totals.tax_minor
    row.shipping_minor = totals.shipping_minor
    row.total_minor = totals.total_minor
    row.amount_paid_minor = totals.amount_paid_minor
    row.notes = invoice.notes
    row.terms = invoice.terms
    row.payment_url = invoice.payment_url
    row.page_size = page_size
    row.style = style.model_dump(mode="json")
    row.logo = await _logo(session, user, invoice.logo_data_uri)
    row.items = [
        InvoiceItem(
            position=position,
            description=item.description,
            quantity=item.quantity,
            rate_minor=item.rate_minor,
            amount_minor=item.amount_minor,
        )
        for position, item in enumerate(invoice.items)
    ]

    # Reassigned, not mutated: SQLAlchemy doesn't see changes inside a dict.
    user.last_numbers = {**(user.last_numbers or {}), row.type: invoice.number}
    # Remember the first business details and logo used, so the next invoice
    # starts with them filled in. Later changes are made in settings.
    if not any((user.sender or {}).values()):
        user.sender = row.sender
    if user.logo_data_uri is None and invoice.logo_data_uri:
        user.logo_data_uri = invoice.logo_data_uri


async def _logo(session: AsyncSession, user: User, data_uri: str | None) -> Logo | None:
    if not data_uri:
        return None
    digest = hashlib.sha256(data_uri.encode()).hexdigest()
    existing = await session.scalar(
        select(Logo).where(Logo.user_id == user.id, Logo.sha256 == digest)
    )
    if existing is not None:
        return existing
    logo = Logo(user_id=user.id, sha256=digest, data_uri=data_uri)
    session.add(logo)
    return logo


def to_schema(row: InvoiceRow) -> Invoice:
    return Invoice(
        type=row.type,
        language=row.language,
        number=row.number,
        currency=row.currency,
        issue_date=row.issue_date,
        due_date=row.due_date,
        payment_terms=row.payment_terms,
        po_number=row.po_number,
        sender=Party(**row.sender),
        client=Party(**row.client_snapshot),
        ship_to=row.ship_to,
        items=[
            LineItem(
                description=item.description,
                quantity=item.quantity,
                rate_minor=item.rate_minor,
            )
            for item in row.items
        ],
        tax=Adjustment(type=row.tax_type, value=row.tax_value),
        discount=Adjustment(type=row.discount_type, value=row.discount_value),
        shipping_minor=row.shipping_minor,
        amount_paid_minor=row.amount_paid_minor,
        notes=row.notes,
        terms=row.terms,
        payment_url=row.payment_url,
        logo_data_uri=row.logo.data_uri if row.logo else None,
    )


def stored_totals(row: InvoiceRow) -> Totals:
    return Totals(
        subtotal_minor=row.subtotal_minor,
        discount_minor=row.discount_minor,
        tax_minor=row.tax_minor,
        shipping_minor=row.shipping_minor,
        total_minor=row.total_minor,
        amount_paid_minor=row.amount_paid_minor,
        balance_due_minor=row.total_minor - row.amount_paid_minor,
    )


def status_of(row: InvoiceRow) -> str:
    """The stored status, or 'overdue' once a sent invoice passes its due date,
    or 'expired' once a sent quote passes the date it was valid until.

    Worked out on read. Storing it would need a job running every night just to
    keep a column true.
    """
    today = datetime.now(UTC).date()
    if row.status == "sent" and row.due_date and row.due_date < today:
        if row.type == DocumentType.INVOICE:
            return "overdue"
        if row.type == DocumentType.QUOTE:
            return "expired"
    return row.status


def to_saved(row: InvoiceRow) -> SavedInvoice:
    return SavedInvoice(
        id=row.id,
        status=status_of(row),
        client_id=row.client_id,
        page_size=row.page_size,
        style=Style(**(row.style or {})),
        share_token=row.share_token,
        invoice=to_schema(row),
        created_at=row.created_at,
        updated_at=row.updated_at,
    )
