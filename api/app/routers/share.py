"""The read-only page a customer opens from a link. No account needed."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.auth.deps import SessionDep
from app.models import Invoice as InvoiceRow
from app.pdf.renderer import render_pdf
from app.routers.pdf import limit_rendering, pdf_response
from app.schemas.invoice import Style
from app.schemas.saved import SharedInvoice
from app.services import invoices as store
from app.services.events import EventName, track
from app.services.plans import allowed_style, is_branded

router = APIRouter(prefix="/share", tags=["share"])


async def _shared(session: AsyncSession, token: uuid.UUID) -> InvoiceRow:
    row = await session.scalar(
        select(InvoiceRow)
        .where(InvoiceRow.share_token == token)
        .options(
            selectinload(InvoiceRow.items),
            selectinload(InvoiceRow.logo),
            selectinload(InvoiceRow.user),
        )
    )
    if row is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "This invoice link is no longer available."
        )
    return row


@router.get("/{token}", response_model=SharedInvoice)
async def view(
    token: uuid.UUID,
    session: SessionDep,
    response: Response,
    background: BackgroundTasks,
):
    row = await _shared(session, token)
    background.add_task(track, EventName.LINK_OPENED, row.user_id)
    response.headers["Cache-Control"] = "private, no-store"
    return SharedInvoice(
        invoice=store.to_schema(row),
        totals=store.stored_totals(row),
        style=allowed_style(row.user, Style(**(row.style or {}))),
        page_size=row.page_size,
        status=store.status_of(row),
        branded=is_branded(row.user),
    )


@router.get(
    "/{token}/pdf", response_class=Response, dependencies=[Depends(limit_rendering)]
)
async def download(token: uuid.UUID, request: Request, session: SessionDep):
    row = await _shared(session, token)
    pdf = await render_pdf(
        request.app.state.browser,
        store.to_schema(row),
        row.page_size,
        style=allowed_style(row.user, Style(**(row.style or {}))),
        branded=is_branded(row.user),
        totals=store.stored_totals(row),
    )
    return pdf_response(pdf, row.number)
