"""Inviting people into an account, joining, and leaving."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.deps import CurrentUser, SessionDep
from app.auth.security import hash_reset_token, new_reset_token
from app.config import settings
from app.models import TeamInvite, User
from app.schemas.team import (
    Invite,
    InviteInfo,
    InviteRequest,
    JoinRequest,
    Member,
    NewInvite,
    Team,
)
from app.services.mailer import MailError, send_team_invite
from app.services.plans import require_pro
from app.services.teams import account_for

router = APIRouter(prefix="/team", tags=["team"])


def _member(user: User) -> Member:
    return Member(id=user.id, name=user.name, email=user.email)


def _display(user: User) -> str:
    return (user.sender or {}).get("name") or user.name or user.email


async def _members(session: AsyncSession, owner: User) -> list[User]:
    rows = await session.scalars(
        select(User).where(User.team_owner_id == owner.id).order_by(User.email)
    )
    return list(rows)


async def _live_invites(session: AsyncSession, owner: User) -> list[TeamInvite]:
    rows = await session.scalars(
        select(TeamInvite)
        .where(
            TeamInvite.owner_id == owner.id,
            TeamInvite.expires_at > datetime.now(UTC),
        )
        .order_by(TeamInvite.created_at)
    )
    return list(rows)


def _owner_only(user: User) -> None:
    if user.team_owner_id is not None:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN, "Only the account owner can change the team."
        )


@router.get("", response_model=Team)
async def read(user: CurrentUser, session: SessionDep):
    account = await account_for(session, user)
    if account is not user:
        return Team(
            role="member",
            owner=_member(account),
            members=[],
            invites=[],
            limit=settings.team_member_limit,
        )
    return Team(
        role="owner",
        owner=_member(user),
        members=[_member(m) for m in await _members(session, user)],
        invites=[
            Invite(id=i.id, email=i.email, expires_at=i.expires_at)
            for i in await _live_invites(session, user)
        ],
        limit=settings.team_member_limit,
    )


@router.post("/invites", response_model=NewInvite, status_code=status.HTTP_201_CREATED)
async def invite(body: InviteRequest, user: CurrentUser, session: SessionDep):
    _owner_only(user)
    require_pro(user, "Adding team members")
    email = body.email.lower()
    if email == user.email:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, "That's your own email address."
        )

    # One at a time per owner, so two invites can't both take the last seat.
    await session.execute(select(User.id).where(User.id == user.id).with_for_update())
    members = await _members(session, user)
    if any(m.email == email for m in members):
        raise HTTPException(status.HTTP_409_CONFLICT, "They are already on your team.")
    # Inviting the same person again replaces the old link.
    await session.execute(
        delete(TeamInvite).where(
            TeamInvite.owner_id == user.id, TeamInvite.email == email
        )
    )
    if len(members) + len(await _live_invites(session, user)) >= (
        settings.team_member_limit
    ):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"A team can have up to {settings.team_member_limit} people besides you, "
            "counting open invites.",
        )

    token, token_hash = new_reset_token()
    row = TeamInvite(
        owner_id=user.id,
        email=email,
        token_hash=token_hash,
        expires_at=datetime.now(UTC) + timedelta(days=settings.team_invite_ttl_days),
    )
    session.add(row)
    await session.commit()

    url = f"{settings.app_base_url.rstrip('/')}/join?token={token}"
    try:
        await send_team_invite(to=email, owner_name=_display(user), url=url)
        emailed = True
    except MailError:
        # The owner is given the link either way and can pass it on.
        emailed = False
    return NewInvite(
        id=row.id, email=email, expires_at=row.expires_at, url=url, emailed=emailed
    )


@router.delete("/invites/{invite_id}", status_code=status.HTTP_204_NO_CONTENT)
async def cancel_invite(invite_id: uuid.UUID, user: CurrentUser, session: SessionDep):
    await session.execute(
        delete(TeamInvite).where(
            TeamInvite.id == invite_id, TeamInvite.owner_id == user.id
        )
    )


@router.delete("/members/{member_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_member(member_id: uuid.UUID, user: CurrentUser, session: SessionDep):
    member = await session.get(User, member_id)
    if member is None or member.team_owner_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "They are not on your team.")
    member.team_owner_id = None


@router.post("/leave", status_code=status.HTTP_204_NO_CONTENT)
async def leave(user: CurrentUser):
    user.team_owner_id = None


async def _find(session: AsyncSession, token: str) -> tuple[TeamInvite, User]:
    row = await session.scalar(
        select(TeamInvite).where(
            TeamInvite.token_hash == hash_reset_token(token),
            TeamInvite.expires_at > datetime.now(UTC),
        )
    )
    owner = await session.get(User, row.owner_id) if row else None
    if row is None or owner is None or not owner.is_pro:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "This invitation is no longer valid. Ask for a new one.",
        )
    return row, owner


@router.get("/invite", response_model=InviteInfo)
async def invite_info(
    token: Annotated[str, Query(min_length=1, max_length=200)], session: SessionDep
):
    """Who is inviting whom, for the page the link opens. No sign-in needed:
    only someone holding the link can ask."""
    row, owner = await _find(session, token)
    return InviteInfo(owner_name=_display(owner), email=row.email)


@router.post("/join", status_code=status.HTTP_204_NO_CONTENT)
async def join(body: JoinRequest, user: CurrentUser, session: SessionDep):
    row, owner = await _find(session, body.token)
    if row.email != user.email:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            f"This invitation is for {row.email}. Sign in with that address to accept it.",
        )
    if user.team_owner_id not in (None, owner.id):
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Leave your current team before joining another."
        )
    has_team = await session.scalar(
        select(func.count()).select_from(User).where(User.team_owner_id == user.id)
    )
    if has_team:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "You have a team of your own. Remove its members before joining another.",
        )
    user.team_owner_id = owner.id
    await session.delete(row)
