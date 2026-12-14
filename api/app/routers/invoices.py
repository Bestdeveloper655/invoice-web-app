"""Saved invoices: history, editing, download and email."""

from __future__ import annotations

import uuid
from datetime import date
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Request, Response, status
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.deps import CurrentUser, SessionDep
from app.models import Client, InvoiceEmail, User
from app.models import Invoice as InvoiceRow
from app.pdf.renderer import render_pdf
from app.routers.pdf import pdf_response
from app.schemas.invoice import Invoice, Style
from app.schemas.saved import (
    EmailInvoiceRequest,
    EmailInvoiceResult,
    InvoiceList,
    InvoiceSummary,
    NextNumber,
    SavedInvoice,
    SaveInvoiceRequest,
    StatusRequest,
)
from app.services import invoices as store
from app.services.ai.usage import month_start
from app.services.mailer import MailError, MailNotConfigured, send_invoice
from app.services.money import format_amount
from app.services.plans import allowed_style, email_limit, is_branded

router = APIRouter(prefix="/invoices", tags=["invoices"])


async def _get(session: AsyncSession, user: User, invoice_id: uuid.UUID) -> InvoiceRow:
    row = await store.load(session, user, invoice_id)
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That invoice was not found.")
    return row


def _number_conflict(number: str) -> HTTPException:
    return HTTPException(
        status.HTTP_409_CONFLICT,
        f"You already have an invoice numbered {number}. Change the number and "
        "save again.",
    )


async def _save(
    session: AsyncSession, user: User, row: InvoiceRow, body: SaveInvoiceRequest
) -> SavedInvoice:
    invoice = body.invoice
    invoice.number = invoice.number.strip() or await store.next_number(session, user)
    if await store.number_taken(session, user, invoice.number, except_id=row.id):
        raise _number_conflict(invoice.number)

    client_id = body.client_id
    if client_id is not None:
        # Never link to a client that belongs to someone else.
        client_id = await session.scalar(
            select(Client.id).where(Client.id == client_id, Client.user_id == user.id)
        )

    await store.write(
        session,
        user,
        row,
        invoice,
        page_size=body.page_size,
        style=allowed_style(user, body.style),
        client_id=client_id,
    )
    session.add(row)
    try:
        await session.flush()
    except IntegrityError as exc:
        # Two saves raced past the check above.
        raise _number_conflict(invoice.number) from exc
    await session.refresh(row, ["created_at", "updated_at"])
    return store.to_saved(row)


@router.get("", response_model=InvoiceList)
async def list_invoices(
    user: CurrentUser,
    session: SessionDep,
    q: Annotated[str, Query(max_length=100)] = "",
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    saved = await session.scalar(
        select(func.count()).select_from(InvoiceRow).where(InvoiceRow.user_id == user.id)
    )
    reachable = store.visible_ids(user)
    reachable_count = await session.scalar(
        select(func.count()).select_from(reachable.subquery())
    )

    query = select(InvoiceRow).where(InvoiceRow.id.in_(reachable))
    if q.strip():
        term = q.strip()
        query = query.where(
            InvoiceRow.number.icontains(term, autoescape=True)
            | InvoiceRow.client_snapshot["name"].astext.icontains(term, autoescape=True)
        )
    total = await session.scalar(select(func.count()).select_from(query.subquery()))
    rows = await session.scalars(
        query.order_by(InvoiceRow.created_at.desc(), InvoiceRow.id)
        .limit(limit)
        .offset(offset)
    )
    return InvoiceList(
        items=[
            InvoiceSummary(
                id=row.id,
                number=row.number,
                client_name=row.client_snapshot.get("name", ""),
                currency=row.currency,
                total_minor=row.total_minor,
                issue_date=row.issue_date,
                due_date=row.due_date,
                status=store.status_of(row),
                share_token=row.share_token,
                created_at=row.created_at,
            )
            for row in rows
        ],
        total=total or 0,
        hidden=(saved or 0) - (reachable_count or 0),
    )


# Before the /{invoice_id} routes, or "next-number" is read as an id.
@router.get("/next-number", response_model=NextNumber)
async def next_number(user: CurrentUser, session: SessionDep):
    return NextNumber(number=await store.next_number(session, user))


@router.post("", response_model=SavedInvoice, status_code=status.HTTP_201_CREATED)
async def create(body: SaveInvoiceRequest, user: CurrentUser, session: SessionDep):
    return await _save(session, user, InvoiceRow(user_id=user.id), body)


@router.get("/{invoice_id}", response_model=SavedInvoice)
async def read(invoice_id: uuid.UUID, user: CurrentUser, session: SessionDep):
    return store.to_saved(await _get(session, user, invoice_id))


@router.put("/{invoice_id}", response_model=SavedInvoice)
async def update(
    invoice_id: uuid.UUID,
    body: SaveInvoiceRequest,
    user: CurrentUser,
    session: SessionDep,
):
    return await _save(session, user, await _get(session, user, invoice_id), body)


@router.patch("/{invoice_id}/status", response_model=SavedInvoice)
async def set_status(
    invoice_id: uuid.UUID, body: StatusRequest, user: CurrentUser, session: SessionDep
):
    row = await _get(session, user, invoice_id)
    row.status = body.status
    await session.flush()
    await session.refresh(row, ["updated_at"])
    return store.to_saved(row)


@router.post(
    "/{invoice_id}/duplicate",
    response_model=SavedInvoice,
    status_code=status.HTTP_201_CREATED,
)
async def duplicate(invoice_id: uuid.UUID, user: CurrentUser, session: SessionDep):
    """Copy an invoice as a new draft: next number, dated today, nothing paid."""
    source = await _get(session, user, invoice_id)
    invoice: Invoice = store.to_schema(source)
    today = date.today()
    if invoice.due_date is not None:
        # Keep the same time to pay, not the same deadline.
        term = (
            invoice.due_date - invoice.issue_date if invoice.issue_date else None
        )
        invoice.due_date = today + term if term is not None else None
    invoice.issue_date = today
    invoice.number = ""
    invoice.amount_paid_minor = 0
    return await _save(
        session,
        user,
        InvoiceRow(user_id=user.id),
        SaveInvoiceRequest(
            invoice=invoice,
            page_size=source.page_size,
            style=Style(**(source.style or {})),
            client_id=source.client_id,
        ),
    )


@router.delete("/{invoice_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove(invoice_id: uuid.UUID, user: CurrentUser, session: SessionDep):
    row = await _get(session, user, invoice_id)
    await session.execute(delete(InvoiceRow).where(InvoiceRow.id == row.id))


async def _pdf(request: Request, user: User, row: InvoiceRow) -> bytes:
    return await render_pdf(
        request.app.state.browser,
        store.to_schema(row),
        row.page_size,
        style=allowed_style(user, Style(**(row.style or {}))),
        branded=is_branded(user),
        totals=store.stored_totals(row),
    )


@router.get("/{invoice_id}/pdf", response_class=Response)
async def download(
    invoice_id: uuid.UUID, request: Request, user: CurrentUser, session: SessionDep
):
    row = await _get(session, user, invoice_id)
    return pdf_response(await _pdf(request, user, row), row.number)


@router.post("/{invoice_id}/email", response_model=EmailInvoiceResult)
async def email(
    invoice_id: uuid.UUID,
    body: EmailInvoiceRequest,
    request: Request,
    user: CurrentUser,
    session: SessionDep,
):
    """Send the PDF and the share link to a customer.

    The message text is fixed. These go out from our domain to addresses the
    sender chose, and a free-text body would make that a spam service.
    """
    row = await _get(session, user, invoice_id)

    # Lock the user so two sends at once can't both take the last one left.
    await session.execute(select(User.id).where(User.id == user.id).with_for_update())
    sent = await session.scalar(
        select(func.count())
        .select_from(InvoiceEmail)
        .where(InvoiceEmail.user_id == user.id, InvoiceEmail.created_at >= month_start())
    )
    remaining = email_limit(user) - (sent or 0)
    if remaining <= 0:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            f"You've sent all {email_limit(user)} invoice emails for this month. "
            "The limit resets on the 1st.",
        )
    reservation = InvoiceEmail(user_id=user.id, invoice_id=row.id, recipient=body.to)
    session.add(reservation)
    await session.commit()

    try:
        pdf = await _pdf(request, user, row)
        await send_invoice(
            to=body.to,
            reply_to=user.email,
            sender_name=row.sender.get("name") or user.name or user.email,
            number=row.number,
            amount=f"{row.currency} "
            + format_amount(row.total_minor - row.amount_paid_minor, row.currency),
            due=row.due_date.isoformat() if row.due_date else None,
            share_token=str(row.share_token),
            pdf=pdf,
        )
    except Exception as exc:
        # It never went out, so it doesn't count.
        await session.delete(reservation)
        await session.commit()
        if isinstance(exc, MailNotConfigured):
            raise HTTPException(
                status.HTTP_503_SERVICE_UNAVAILABLE,
                "Email isn't set up on this server yet, so nothing was sent.",
            ) from exc
        if isinstance(exc, MailError):
            raise HTTPException(
                status.HTTP_502_BAD_GATEWAY,
                "The email could not be sent. Check the address and try again.",
            ) from exc
        raise

    if row.status == "draft":
        row.status = "sent"
    return EmailInvoiceResult(remaining=remaining - 1)
