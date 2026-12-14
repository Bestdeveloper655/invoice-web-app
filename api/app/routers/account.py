"""Data export and account deletion."""

from __future__ import annotations

import json
from datetime import UTC, datetime

from fastapi import APIRouter, HTTPException, Response, status
from sqlalchemy import delete, select
from sqlalchemy.orm import selectinload

from app.auth.deps import CurrentUser, SessionDep
from app.auth.security import verify_password
from app.auth.session import clear_session_cookie
from app.models import (
    AiUsageLog,
    ApiKey,
    Client,
    InvoiceEmail,
    LoginAttempt,
    RecurringSchedule,
    User,
)
from app.models import Invoice as InvoiceRow
from app.schemas.auth import DeleteAccountRequest
from app.schemas.saved import ClientOut
from app.services import billing, paddle
from app.services import invoices as store

router = APIRouter(prefix="/account", tags=["account"])


@router.get("/export", response_class=Response)
async def export(user: CurrentUser, session: SessionDep):
    """Everything held about this user, as one JSON file.

    Includes invoices beyond the free history limit. The limit is on using
    them in the app, not on someone's right to their own records.
    """
    invoices = await session.scalars(
        select(InvoiceRow)
        .where(InvoiceRow.user_id == user.id)
        .order_by(InvoiceRow.created_at)
        .options(selectinload(InvoiceRow.items), selectinload(InvoiceRow.logo))
    )
    clients = await session.scalars(select(Client).where(Client.user_id == user.id))
    ai_calls = await session.scalars(
        select(AiUsageLog)
        .where(AiUsageLog.user_id == user.id)
        .order_by(AiUsageLog.created_at)
    )
    emails = await session.scalars(
        select(InvoiceEmail)
        .where(InvoiceEmail.user_id == user.id)
        .order_by(InvoiceEmail.created_at)
    )
    schedules = await session.scalars(
        select(RecurringSchedule).where(RecurringSchedule.user_id == user.id)
    )
    api_keys = await session.scalars(select(ApiKey).where(ApiKey.user_id == user.id))
    members = await session.scalars(
        select(User.email).where(User.team_owner_id == user.id)
    )
    data = {
        "exported_at": datetime.now(UTC).isoformat(),
        "account": {
            "email": user.email,
            "name": user.name,
            "plan": user.effective_plan,
            "created_at": user.created_at.isoformat(),
            "sender": user.sender,
            "logo_data_uri": user.logo_data_uri,
        },
        "invoices": [store.to_saved(row).model_dump(mode="json") for row in invoices],
        "clients": [
            ClientOut.model_validate(row).model_dump(mode="json") for row in clients
        ],
        "recurring": [
            {
                "invoice_id": str(s.source_invoice_id),
                "frequency": s.frequency,
                "next": s.next_run_at.isoformat(),
                "active": s.active,
                "email_to": s.email_to,
            }
            for s in schedules
        ],
        "subscriptions": [
            {
                "status": s.status,
                "interval": s.interval,
                "started": s.created_at.isoformat(),
                "paid_until": s.current_period_end.isoformat()
                if s.current_period_end
                else None,
            }
            for s in await billing.subscriptions_of(session, user)
        ],
        "api_keys": [
            {"name": k.name, "created_at": k.created_at.isoformat()} for k in api_keys
        ],
        "team_members": list(members),
        "ai_usage": [
            {"feature": c.feature, "at": c.created_at.isoformat()} for c in ai_calls
        ],
        "emails_sent": [
            {"to": e.recipient, "at": e.created_at.isoformat()} for e in emails
        ],
    }
    return Response(
        json.dumps(data, ensure_ascii=False, indent=2),
        media_type="application/json",
        headers={"Content-Disposition": 'attachment; filename="my-invoice-data.json"'},
    )


@router.post("/delete", status_code=status.HTTP_204_NO_CONTENT)
async def delete_account(
    body: DeleteAccountRequest,
    user: CurrentUser,
    session: SessionDep,
    response: Response,
):
    """Delete the user and everything that belongs to them, at once.

    Asks for the password again, so an unattended browser is not enough. An
    account with no password confirms by typing its email address.
    """
    if user.password_hash:
        confirmed = verify_password(body.confirm, user.password_hash)
    else:
        confirmed = body.confirm.strip().lower() == user.email
    if not confirmed:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "That password is not right."
            if user.password_hash
            else "Type your email address exactly to confirm.",
        )

    # Before anything is deleted: once the account is gone nothing links the
    # person to their subscription, and they would go on being charged.
    for row in await billing.live_subscriptions(session, user):
        try:
            await paddle.cancel(row.provider_sub_id, immediately=True)
        except paddle.PaddleError as exc:
            raise HTTPException(
                status.HTTP_502_BAD_GATEWAY,
                "Your Pro subscription couldn't be cancelled, so nothing has been "
                "deleted. Try again in an hour.",
            ) from exc

    # The foreign keys cascade to invoices, clients, logos, reset tokens and
    # emails. AI usage and subscription rows stay, as records of cost and of
    # sales, with the user id cleared.
    await session.execute(delete(LoginAttempt).where(LoginAttempt.email == user.email))
    await session.execute(delete(User).where(User.id == user.id))
    clear_session_cookie(response)
