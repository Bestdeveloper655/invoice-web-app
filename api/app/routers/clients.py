"""Saved clients. Pro only, enforced on every route."""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.deps import CurrentUser, SessionDep
from app.models import Client, User
from app.schemas.saved import ClientIn, ClientOut
from app.services.plans import require_pro


async def _pro_user(user: CurrentUser) -> User:
    require_pro(user, "Saving clients")
    return user


ProUser = Annotated[User, Depends(_pro_user)]

router = APIRouter(prefix="/clients", tags=["clients"])


async def _get(session: AsyncSession, user: User, client_id: uuid.UUID) -> Client:
    row = await session.scalar(
        select(Client).where(Client.id == client_id, Client.user_id == user.id)
    )
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That client was not found.")
    return row


async def _flush(session: AsyncSession, name: str) -> None:
    try:
        await session.flush()
    except IntegrityError as exc:
        raise HTTPException(
            status.HTTP_409_CONFLICT, f"You already have a client named {name}."
        ) from exc


@router.get("", response_model=list[ClientOut])
async def list_clients(user: ProUser, session: SessionDep):
    return (
        await session.scalars(
            select(Client)
            .where(Client.user_id == user.id)
            .order_by(func.lower(Client.name))
        )
    ).all()


@router.post("", response_model=ClientOut, status_code=status.HTTP_201_CREATED)
async def create(body: ClientIn, user: ProUser, session: SessionDep):
    row = Client(user_id=user.id, **body.model_dump())
    session.add(row)
    await _flush(session, body.name)
    return row


@router.put("/{client_id}", response_model=ClientOut)
async def update(
    client_id: uuid.UUID, body: ClientIn, user: ProUser, session: SessionDep
):
    row = await _get(session, user, client_id)
    for field, value in body.model_dump().items():
        setattr(row, field, value)
    await _flush(session, body.name)
    return row


@router.delete("/{client_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove(client_id: uuid.UUID, user: ProUser, session: SessionDep):
    """Invoices already made for this client keep their own copy of it."""
    await session.delete(await _get(session, user, client_id))
