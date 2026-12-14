"""What Stripe and Paddle have in common.

Each has a module with the same functions: `prices`, `start_checkout`, `cancel`,
`keep`, `portal_url` and `read_webhook`. They turn the provider's own idea of a
subscription into the one below, and nothing outside them knows the difference.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime


class PaymentError(RuntimeError):
    """The provider refused a request or could not be reached."""

    def __init__(self, message: str, *, code: str = "") -> None:
        super().__init__(message)
        self.code = code


class InvalidSignature(ValueError):
    """A webhook that didn't come from the provider."""


@dataclass(frozen=True)
class SubscriptionState:
    """A subscription as it stood at `as_of`."""

    provider: str
    id: str
    customer_id: str
    # active | trialing | past_due entitle or may entitle. Anything else doesn't.
    status: str
    interval: str
    # As we attached it when the purchase was started. Not yet known to be real.
    user_id: str
    period_end: datetime | None
    # Set once it has been cancelled but has paid time left.
    ends_at: datetime | None
    # Whether it is for Pro, and not something else the same account sells.
    is_pro: bool
    as_of: datetime
    raw: dict = field(repr=False)
