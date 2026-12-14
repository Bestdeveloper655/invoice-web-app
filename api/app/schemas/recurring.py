import uuid
from datetime import date
from typing import Literal

from pydantic import BaseModel, EmailStr

Frequency = Literal["weekly", "monthly", "quarterly", "yearly"]


class ScheduleIn(BaseModel):
    frequency: Frequency
    starts_on: date
    # Null makes the invoice without sending it.
    email_to: EmailStr | None = None


class NewSchedule(ScheduleIn):
    invoice_id: uuid.UUID


class SetActive(BaseModel):
    active: bool


class ScheduleOut(BaseModel):
    id: uuid.UUID
    invoice_id: uuid.UUID
    number: str
    client_name: str
    currency: str
    total_minor: int
    frequency: Frequency
    starts_on: date
    next_run_at: date
    last_run_at: date | None
    active: bool
    email_to: str
    last_error: str | None
