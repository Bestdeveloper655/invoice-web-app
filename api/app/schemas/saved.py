"""Shapes for invoices and clients kept on an account."""

import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator

from app.schemas.invoice import DocumentType, Invoice, PageSize, Party, Style, Totals


class SaveInvoiceRequest(BaseModel):
    invoice: Invoice
    page_size: PageSize = "A4"
    style: Style = Field(default_factory=Style)
    client_id: uuid.UUID | None = None


class SavedInvoice(BaseModel):
    id: uuid.UUID
    status: str
    client_id: uuid.UUID | None
    page_size: str
    style: Style
    share_token: uuid.UUID
    invoice: Invoice
    created_at: datetime
    updated_at: datetime


class InvoiceSummary(BaseModel):
    """One row of the history list: no items and no logo."""

    id: uuid.UUID
    type: DocumentType
    number: str
    client_name: str
    currency: str
    total_minor: int
    issue_date: date | None
    due_date: date | None
    status: str
    share_token: uuid.UUID
    created_at: datetime


class InvoiceList(BaseModel):
    items: list[InvoiceSummary]
    total: int
    # Saved, but out of reach on this plan.
    hidden: int


class NextNumber(BaseModel):
    number: str


class StatusRequest(BaseModel):
    # Which of these apply depends on the document type.
    status: Literal["draft", "sent", "paid", "accepted", "declined"]


class ConvertRequest(BaseModel):
    type: DocumentType


class EmailInvoiceRequest(BaseModel):
    to: EmailStr


class EmailInvoiceResult(BaseModel):
    remaining: int


class SharedInvoice(BaseModel):
    """What anyone holding the link sees. Carries no account details."""

    invoice: Invoice
    totals: Totals
    style: Style
    page_size: str
    status: str
    branded: bool


class ClientIn(Party):
    name: str = Field(min_length=1, max_length=200)

    @field_validator("name")
    @classmethod
    def _not_blank(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Enter a name for this client.")
        return v.strip()


class ClientOut(Party):
    id: uuid.UUID

    model_config = {"from_attributes": True}
