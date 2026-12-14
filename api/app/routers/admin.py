"""Admin dashboard. Every route sits behind `current_admin`."""

from __future__ import annotations

import logging
import uuid
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_, select

from app.auth.deps import CurrentAdmin, SessionDep, current_admin
from app.config import settings
from app.models import AiUsageLog, Event, Invoice, Subscription, User
from app.schemas.admin import (
    AdminStats,
    AdminUser,
    AdminUserList,
    EventCount,
    FeatureUsage,
    SetPlanRequest,
)
from app.services.ai.usage import month_start

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/admin", tags=["admin"], dependencies=[Depends(current_admin)]
)


def _cutoff() -> datetime:
    return datetime.now(UTC) - timedelta(days=settings.plan_grace_days)


def _paying():
    return User.paid_until > _cutoff()


def _pro_now():
    """`User.is_pro` as SQL."""
    granted = (User.plan == "pro") & or_(
        User.plan_expires_at.is_(None), User.plan_expires_at > _cutoff()
    )
    return or_(granted, _paying())


@router.get("/stats", response_model=AdminStats)
async def stats(session: SessionDep):
    recent = datetime.now(UTC) - timedelta(days=30)

    async def count(model, *where) -> int:
        return (
            await session.scalar(select(func.count()).select_from(model).where(*where))
            or 0
        )

    async def cost(*where):
        return await session.scalar(
            select(func.coalesce(func.sum(AiUsageLog.cost_usd), 0)).where(*where)
        )

    this_month = AiUsageLog.created_at >= month_start()
    by_feature = await session.execute(
        select(
            AiUsageLog.feature,
            func.count(),
            func.count().filter(AiUsageLog.succeeded.is_(False)),
            func.sum(AiUsageLog.cost_usd),
        )
        .where(this_month)
        .group_by(AiUsageLog.feature)
        .order_by(func.sum(AiUsageLog.cost_usd).desc())
    )
    events = await session.execute(
        select(
            Event.name, func.count(), func.count().filter(Event.user_id.is_(None))
        )
        .where(Event.created_at >= recent)
        .group_by(Event.name)
        .order_by(func.count().desc())
    )
    return AdminStats(
        users=await count(User),
        pro_users=await count(User, _pro_now()),
        paying_users=await count(User, _paying()),
        new_users_30d=await count(User, User.created_at >= recent),
        invoices=await count(Invoice),
        invoices_30d=await count(Invoice, Invoice.created_at >= recent),
        ai_calls_month=await count(AiUsageLog, this_month),
        ai_cost_month_usd=await cost(this_month),
        ai_cost_total_usd=await cost(),
        ai_by_feature_month=[
            FeatureUsage(feature=f, calls=calls, failed=failed, cost_usd=spent)
            for f, calls, failed, spent in by_feature
        ],
        events_30d=[
            EventCount(name=name, total=total, guests=guests)
            for name, total, guests in events
        ],
    )


_INVOICES = (
    select(func.count())
    .select_from(Invoice)
    .where(Invoice.user_id == User.id)
    .scalar_subquery()
)
_AI_CALLS = (
    select(func.count())
    .select_from(AiUsageLog)
    .where(AiUsageLog.user_id == User.id)
    .scalar_subquery()
)
_AI_COST = (
    select(func.coalesce(func.sum(AiUsageLog.cost_usd), 0))
    .where(AiUsageLog.user_id == User.id)
    .scalar_subquery()
)


_SUBSCRIPTION = (
    select(Subscription.status)
    .where(Subscription.user_id == User.id)
    .order_by(Subscription.created_at.desc())
    .limit(1)
    .scalar_subquery()
)


def _to_admin_user(
    user: User, invoices: int, ai_calls: int, ai_cost, subscription: str | None
) -> AdminUser:
    return AdminUser(
        id=user.id,
        email=user.email,
        name=user.name,
        auth_provider=user.auth_provider,
        plan=user.plan,
        plan_expires_at=user.plan_expires_at,
        is_pro=user.is_pro,
        subscription=subscription,
        paid_until=user.paid_until,
        is_admin=user.is_admin,
        invoices=invoices,
        ai_calls=ai_calls,
        ai_cost_usd=ai_cost,
        created_at=user.created_at,
    )


@router.get("/users", response_model=AdminUserList)
async def users(
    session: SessionDep,
    q: Annotated[str, Query(max_length=100)] = "",
    limit: Annotated[int, Query(ge=1, le=100)] = 25,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    term = q.strip()
    where = (
        [
            User.email.icontains(term, autoescape=True)
            | User.name.icontains(term, autoescape=True)
        ]
        if term
        else []
    )
    total = await session.scalar(select(func.count()).select_from(User).where(*where))
    rows = await session.execute(
        select(User, _INVOICES, _AI_CALLS, _AI_COST, _SUBSCRIPTION)
        .where(*where)
        .order_by(User.created_at.desc(), User.id)
        .limit(limit)
        .offset(offset)
    )
    return AdminUserList(items=[_to_admin_user(*row) for row in rows], total=total or 0)


@router.put("/users/{user_id}/plan", response_model=AdminUser)
async def set_plan(
    user_id: uuid.UUID, body: SetPlanRequest, admin: CurrentAdmin, session: SessionDep
):
    user = await session.get(User, user_id)
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That user was not found.")
    user.plan = body.plan
    user.plan_expires_at = body.plan_expires_at if body.plan == "pro" else None
    await session.flush()
    logger.info("Admin %s set %s to %s", admin.id, user.id, body.plan)
    row = (
        await session.execute(
            select(User, _INVOICES, _AI_CALLS, _AI_COST, _SUBSCRIPTION).where(User.id == user_id)
        )
    ).one()
    return _to_admin_user(*row)
