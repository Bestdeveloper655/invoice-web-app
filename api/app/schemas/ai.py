import uuid
from typing import Literal

from pydantic import BaseModel, Field

from app.config import settings
from app.schemas.invoice import Invoice


class ExtractTextRequest(BaseModel):
    text: str = Field(min_length=1, max_length=settings.ai_max_text_chars)


class ExtractResponse(BaseModel):
    """A draft, explicitly labelled as one.

    `confidence` and `warnings` ride alongside the invoice rather than being
    folded into it, so the UI can show the user what to check. An extraction
    presented as finished is the failure mode worth designing against — the
    numbers look authoritative whether or not they were read correctly.
    """

    invoice: Invoice
    confidence: str
    warnings: list[str]
    # "Net 30", as a number. The editor turns it into a due date, since it knows
    # the invoice's date and what day it is for the user.
    days_to_pay: int | None
    quota_remaining: int


class RewriteRequest(BaseModel):
    text: str = Field(min_length=1, max_length=500)


class RewriteResponse(BaseModel):
    text: str
    quota_remaining: int


class ReminderRequest(BaseModel):
    invoice_id: uuid.UUID
    tone: Literal["friendly", "firm"] = "friendly"


class ReminderResponse(BaseModel):
    subject: str
    body: str
    quota_remaining: int


class AiStatus(BaseModel):
    configured: bool
    quota: int
    quota_remaining: int
    # Free uses are for the life of the account; Pro's come back every month.
    quota_period: Literal["lifetime", "month"]
    # "Improve" and reminder drafts. On Pro the same allowance as above; on
    # Free a separate one that comes back monthly.
    assist_quota: int
    assist_remaining: int
    max_upload_mb: float
    max_text_chars: int
