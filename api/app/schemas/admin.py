import uuid
from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel


class FeatureUsage(BaseModel):
    feature: str
    calls: int
    failed: int
    cost_usd: Decimal


class EventCount(BaseModel):
    name: str
    total: int
    # By people without an account. Only downloads can be.
    guests: int


class AdminStats(BaseModel):
    users: int
    pro_users: int
    # Of those, how many are paying for it.
    paying_users: int
    new_users_30d: int
    invoices: int
    invoices_30d: int
    ai_calls_month: int
    ai_cost_month_usd: Decimal
    ai_cost_total_usd: Decimal
    ai_by_feature_month: list[FeatureUsage]
    events_30d: list[EventCount]


class AdminUser(BaseModel):
    id: uuid.UUID
    email: str
    name: str
    auth_provider: str
    plan: str
    plan_expires_at: datetime | None
    is_pro: bool
    # The subscription's status, if there is or was one.
    subscription: str | None
    paid_until: datetime | None
    is_admin: bool
    invoices: int
    ai_calls: int
    ai_cost_usd: Decimal
    created_at: datetime


class AdminUserList(BaseModel):
    items: list[AdminUser]
    total: int


class SetPlanRequest(BaseModel):
    """Pro as a gift. Separate from a subscription, and doesn't affect one."""

    plan: Literal["free", "pro"]
    # Null on pro means it does not expire.
    plan_expires_at: datetime | None = None
