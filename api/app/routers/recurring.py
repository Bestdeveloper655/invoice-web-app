"""Recurring invoice schedules. Pro only."""

from __future__ import annotations

import uuid
from datetime import date, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.auth.deps import Account, SessionDep
from app.models import RecurringSchedule, User
from app.schemas.invoice import DocumentType
from app.schemas.recurring import NewSchedule, ScheduleIn, ScheduleOut, SetActive
from app.services import invoices as store
from app.services import recurring
from app.services.plans import require_pro


async def _pro_account(account: Account) -> User:
    require_pro(account, "Recurring invoices")
    return account


ProAccount = Annotated[User, Depends(_pro_account)]

router = APIRouter(prefix="/recurring", tags=["recurring"])


def _out(row: RecurringSchedule) -> ScheduleOut:
    source = row.source
    return ScheduleOut(
        id=row.id,
        invoice_id=row.source_invoice_id,
        number=source.number,
        client_name=source.client_snapshot.get("name", ""),
        currency=source.currency,
        total_minor=source.total_minor,
        frequency=row.frequency,
        starts_on=row.starts_on,
        next_run_at=row.next_run_at,
        last_run_at=row.last_run_at,
        active=row.active,
        email_to=row.email_to,
        last_error=row.last_error,
    )


def _check_start(starts_on: date) -> None:
    # A day's slack: it can still be yesterday in UTC for the person choosing.
    if starts_on < recurring.today() - timedelta(days=1):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, "Choose a start date that hasn't passed."
        )


async def _get(
    session: AsyncSession, account: User, schedule_id: uuid.UUID
) -> RecurringSchedule:
    # Locked, so an edit can't be overwritten by a run happening at the same time.
    row = await session.scalar(
        select(RecurringSchedule)
        .where(
            RecurringSchedule.id == schedule_id,
            RecurringSchedule.user_id == account.id,
        )
        .options(selectinload(RecurringSchedule.source))
        .with_for_update()
    )
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That schedule was not found.")
    return row


@router.get("", response_model=list[ScheduleOut])
async def list_schedules(account: ProAccount, session: SessionDep):
    rows = await session.scalars(
        select(RecurringSchedule)
        .where(RecurringSchedule.user_id == account.id)
        .options(selectinload(RecurringSchedule.source))
        .order_by(RecurringSchedule.next_run_at)
    )
    return [_out(row) for row in rows]


@router.post("", response_model=ScheduleOut, status_code=status.HTTP_201_CREATED)
async def create(body: NewSchedule, account: ProAccount, session: SessionDep):
    source = await store.load(session, account, body.invoice_id)
    if source is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That invoice was not found.")
    if source.type != DocumentType.INVOICE:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, "Only an invoice can be repeated."
        )
    _check_start(body.starts_on)
    exists = await session.scalar(
        select(RecurringSchedule.id).where(
            RecurringSchedule.source_invoice_id == source.id
        )
    )
    if exists:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "This invoice already repeats. Change it on the Recurring page.",
        )
    row = RecurringSchedule(
        user_id=account.id,
        source=source,
        frequency=body.frequency,
        starts_on=body.starts_on,
        next_run_at=body.starts_on,
        runs=0,
        active=True,
        email_to=body.email_to or "",
    )
    session.add(row)
    await session.flush()
    return _out(row)


@router.put("/{schedule_id}", response_model=ScheduleOut)
async def update(
    schedule_id: uuid.UUID, body: ScheduleIn, account: ProAccount, session: SessionDep
):
    row = await _get(session, account, schedule_id)
    if body.starts_on != row.next_run_at or body.frequency != row.frequency:
        _check_start(body.starts_on)
        row.frequency = body.frequency
        recurring.restart(row, starts_on=body.starts_on)
    row.email_to = body.email_to or ""
    row.last_error = None
    return _out(row)


@router.patch("/{schedule_id}", response_model=ScheduleOut)
async def set_active(
    schedule_id: uuid.UUID, body: SetActive, account: ProAccount, session: SessionDep
):
    row = await _get(session, account, schedule_id)
    if body.active and not row.active:
        recurring.skip_missed(row)
        row.last_error = None
    row.active = body.active
    return _out(row)


@router.delete("/{schedule_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove(schedule_id: uuid.UUID, account: ProAccount, session: SessionDep):
    """Stops future invoices. Ones already made are kept."""
    await session.delete(await _get(session, account, schedule_id))
