from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class PlanPrice(BaseModel):
    amount_minor: int
    currency: str
    tax: Literal["none", "included", "may_be_added"]


class PlanLimits(BaseModel):
    free_history: int
    free_ai: int
    free_assist: int
    pro_ai: int
    free_emails: int
    pro_emails: int
    team_members: int


class Plans(BaseModel):
    """For the pricing page. `prices` is null when Pro isn't for sale."""

    provider: Literal["stripe", "paddle"] | None
    prices: dict[Literal["month", "year"], PlanPrice] | None
    limits: PlanLimits


class CheckoutRequest(BaseModel):
    interval: Literal["month", "year"]


class PaddleCheckout(BaseModel):
    """What the browser needs to open Paddle's checkout over the page."""

    transaction_id: str
    client_token: str
    sandbox: bool


class Checkout(BaseModel):
    """How to pay. One or the other, depending on the provider."""

    # Stripe: go to this address.
    url: str | None = None
    paddle: PaddleCheckout | None = None


class CheckoutSetup(BaseModel):
    client_token: str
    sandbox: bool


class BillingStatus(BaseModel):
    # none: not on Pro. granted: given by an admin. The rest are paid for.
    state: Literal["none", "granted", "active", "ending", "past_due"]
    interval: Literal["month", "year"] | None = None
    # active: the next payment. ending: when Pro stops. past_due: likewise, if
    # payment doesn't go through. granted: the end date, if there is one.
    date: datetime | None = None
    for_sale: bool


class PortalLink(BaseModel):
    url: str
