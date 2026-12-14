"""Saved invoices: history, editing, download and email."""

from __future__ import annotations

import uuid
from datetime import date
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, HTTPException, Query, Request, Response, status
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.deps import Account, CurrentUser, SessionDep
from app.models import Client, User
from app.models import Invoice as InvoiceRow
from app.routers.pdf import pdf_response
from app.schemas.invoice import DocumentType, Invoice, Style
from app.schemas.saved import (
    ConvertRequest,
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
from app.services.delivery import EmailLimitReached, email_document, pdf_for
from app.services.documents import CONVERSIONS, STATUSES, name_of
from app.services.events import EventName, track
from app.services.mailer import MailError, MailNotConfigured
from app.services.plans import allowed_style

router = APIRouter(prefix="/invoices", tags=["invoices"])


async def _get(session: AsyncSession, user: User, invoice_id: uuid.UUID) -> InvoiceRow:
    row = await store.load(session, user, invoice_id)
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That invoice was not found.")
    return row


def _number_conflict(invoice: Invoice) -> HTTPException:
    return HTTPException(
        status.HTTP_409_CONFLICT,
        f"Number {invoice.number} is already used by another {name_of(invoice.type)}. "
        "Change the number and save again.",
    )


async def _save(
    session: AsyncSession, user: User, row: InvoiceRow, body: SaveInvoiceRequest
) -> SavedInvoice:
    invoice = body.invoice
    if row.type is not None and row.type != invoice.type:
        # Each type has its own numbering and statuses. Converting makes a copy.
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"A saved {name_of(DocumentType(row.type))} can't change type.",
        )
    invoice.number = invoice.number.strip() or await store.next_number(
        session, user, invoice.type
    )
    if await store.number_taken(
        session, user, invoice.type, invoice.number, except_id=row.id
    ):
        raise _number_conflict(invoice)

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
        raise _number_conflict(invoice) from exc
    await session.refresh(row, ["created_at", "updated_at"])
    return store.to_saved(row)


@router.get("", response_model=InvoiceList)
async def list_invoices(
    user: Account,
    session: SessionDep,
    q: Annotated[str, Query(max_length=100)] = "",
    type: DocumentType | None = None,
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
    if type is not None:
        query = query.where(InvoiceRow.type == type)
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
                type=row.type,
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
async def next_number(
    user: Account, session: SessionDep, type: DocumentType = DocumentType.INVOICE
):
    return NextNumber(number=await store.next_number(session, user, type))


@router.post("", response_model=SavedInvoice, status_code=status.HTTP_201_CREATED)
async def create(
    body: SaveInvoiceRequest,
    user: Account,
    session: SessionDep,
    background: BackgroundTasks,
):
    background.add_task(track, EventName.DOCUMENT_SAVED, user.id)
    return await _save(session, user, InvoiceRow(user_id=user.id), body)


@router.get("/{invoice_id}", response_model=SavedInvoice)
async def read(invoice_id: uuid.UUID, user: Account, session: SessionDep):
    return store.to_saved(await _get(session, user, invoice_id))


@router.put("/{invoice_id}", response_model=SavedInvoice)
async def update(
    invoice_id: uuid.UUID,
    body: SaveInvoiceRequest,
    user: Account,
    session: SessionDep,
):
    return await _save(session, user, await _get(session, user, invoice_id), body)


@router.patch("/{invoice_id}/status", response_model=SavedInvoice)
async def set_status(
    invoice_id: uuid.UUID, body: StatusRequest, user: Account, session: SessionDep
):
    row = await _get(session, user, invoice_id)
    kind = DocumentType(row.type)
    if body.status not in STATUSES[kind]:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"A {name_of(kind)} can't be marked as {body.status}.",
        )
    row.status = body.status
    await session.flush()
    await session.refresh(row, ["updated_at"])
    return store.to_saved(row)


@router.post(
    "/{invoice_id}/duplicate",
    response_model=SavedInvoice,
    status_code=status.HTTP_201_CREATED,
)
async def duplicate(invoice_id: uuid.UUID, user: Account, session: SessionDep):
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


@router.post(
    "/{invoice_id}/convert",
    response_model=SavedInvoice,
    status_code=status.HTTP_201_CREATED,
)
async def convert(
    invoice_id: uuid.UUID, body: ConvertRequest, user: Account, session: SessionDep
):
    """Make an invoice from a quote, or a credit note from an invoice."""
    source = await _get(session, user, invoice_id)
    kind = DocumentType(source.type)
    if CONVERSIONS.get(kind) != body.type:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"A {name_of(kind)} can't be turned into that.",
        )
    invoice = store.to_schema(source)
    invoice.type = body.type
    invoice.number = ""
    invoice.issue_date = date.today()
    # A quote's date is how long the offer stood, not when to pay.
    invoice.due_date = None
    invoice.amount_paid_minor = 0
    # So the new document says what it came from.
    reference = f"{name_of(kind).capitalize()} {source.number}"
    if invoice.language == "en" and len(invoice.notes) + len(reference) < 4990:
        invoice.notes = f"{invoice.notes}\n\n{reference}".strip()
    if kind is DocumentType.QUOTE:
        source.status = "accepted"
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
async def remove(invoice_id: uuid.UUID, user: Account, session: SessionDep):
    row = await _get(session, user, invoice_id)
    await session.execute(delete(InvoiceRow).where(InvoiceRow.id == row.id))


@router.get("/{invoice_id}/pdf", response_class=Response)
async def download(
    invoice_id: uuid.UUID,
    request: Request,
    background: BackgroundTasks,
    user: Account,
    session: SessionDep,
):
    row = await _get(session, user, invoice_id)
    pdf = await pdf_for(request.app.state.browser, user, row)
    background.add_task(track, EventName.PDF_DOWNLOADED, user.id)
    return pdf_response(pdf, row.number)


@router.post("/{invoice_id}/email", response_model=EmailInvoiceResult)
async def email(
    invoice_id: uuid.UUID,
    body: EmailInvoiceRequest,
    request: Request,
    background: BackgroundTasks,
    user: Account,
    sender: CurrentUser,
    session: SessionDep,
):
    """Send the PDF and the share link to a customer.

    The message text is fixed. These go out from our domain to addresses the
    sender chose, and a free-text body would make that a spam service.
    """
    row = await _get(session, user, invoice_id)
    try:
        remaining = await email_document(
            session,
            request.app.state.browser,
            user,
            row,
            to=body.to,
            # Whoever pressed send, who on a team may not be the owner.
            reply_to=sender.email,
        )
    except EmailLimitReached as exc:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, str(exc)) from exc
    except MailNotConfigured as exc:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "Email isn't set up on this server yet, so nothing was sent.",
        ) from exc
    except MailError as exc:
        raise HTTPException(
            status.HTTP_502_BAD_GATEWAY,
            "The email could not be sent. Check the address and try again.",
        ) from exc
    background.add_task(track, EventName.DOCUMENT_EMAILED, user.id)
    return EmailInvoiceResult(remaining=remaining)
