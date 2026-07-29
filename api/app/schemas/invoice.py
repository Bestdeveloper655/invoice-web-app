"""The invoice schema.

This is the contract between the editor, the PDF renderer, and (later) the AI
endpoints. Every AI feature returns JSON validated against `Invoice` before it
reaches the UI, so this file is the single definition of what an invoice is.
"""

from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from enum import StrEnum

from pydantic import BaseModel, Field, computed_field, field_validator


class AdjustmentType(StrEnum):
    NONE = "none"
    PERCENT = "percent"
    FLAT = "flat"


class Party(BaseModel):
    name: str = ""
    address: str = ""
    email: str = ""
    phone: str = ""
    tax_number: str = ""


class LineItem(BaseModel):
    description: str = ""
    quantity: Decimal = Decimal(1)
    rate_minor: int = 0  # unit price, minor units

    @computed_field
    @property
    def amount_minor(self) -> int:
        return int(
            (self.quantity * Decimal(self.rate_minor)).quantize(
                Decimal(1), rounding=ROUND_HALF_UP
            )
        )


class Adjustment(BaseModel):
    """Tax or discount: a percentage, a flat minor-unit amount, or off."""

    type: AdjustmentType = AdjustmentType.NONE
    value: Decimal = Decimal(0)


class Invoice(BaseModel):
    number: str = "INV-0001"
    currency: str = Field(default="USD", min_length=3, max_length=3)
    issue_date: date | None = None
    due_date: date | None = None
    payment_terms: str = ""

    sender: Party = Field(default_factory=Party)
    client: Party = Field(default_factory=Party)

    items: list[LineItem] = Field(default_factory=list)

    tax: Adjustment = Field(default_factory=Adjustment)
    discount: Adjustment = Field(default_factory=Adjustment)
    shipping_minor: int = 0
    amount_paid_minor: int = 0

    notes: str = ""
    terms: str = ""
    logo_data_uri: str | None = None

    @field_validator("currency")
    @classmethod
    def _upper(cls, v: str) -> str:
        return v.upper()


class Totals(BaseModel):
    subtotal_minor: int
    discount_minor: int
    tax_minor: int
    shipping_minor: int
    total_minor: int
    amount_paid_minor: int
    balance_due_minor: int


class RenderRequest(BaseModel):
    invoice: Invoice
    page_size: str = Field(default="A4", pattern="^(A4|Letter)$")
