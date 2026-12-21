"""The invoice schema.

This is the contract between the editor, the PDF renderer, and the AI
endpoints. Every AI feature returns JSON validated against `Invoice` before it
reaches the UI, so this file is the single definition of what an invoice is.

The limits are here rather than on each route because the same object arrives
from guests, from accounts and from the AI, and ends up in a headless browser
and in BIGINT columns. They are far above any real invoice.
"""

import base64
import binascii
import json
import re
from datetime import date
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from enum import StrEnum
from pathlib import Path
from typing import Annotated
from urllib.parse import urlsplit

from pydantic import (
    BaseModel,
    Field,
    PlainSerializer,
    computed_field,
    field_validator,
    model_validator,
)

MAX_LOGO_BYTES = 2 * 1024 * 1024
MAX_ITEMS = 200
# Largest integer JavaScript holds exactly. Past it the preview and the PDF
# could disagree, so nothing on an invoice is allowed to reach it.
MAX_MINOR = 2**53 - 1
DECIMAL_PLACES = 8

_TOO_LARGE = "The amounts on this invoice are too large."

_LOGO = re.compile(r"data:image/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})")
_MAGIC = {"png": b"\x89PNG\r\n\x1a\n", "jpeg": b"\xff\xd8\xff"}


def _plain(value: Decimal) -> str:
    """'3.00000000' -> '3'. The database pads to the column's scale, and the
    editor should get back what the user typed."""
    return f"{value.normalize():f}" if value else "0"


Number = Annotated[
    Decimal,
    Field(
        ge=-1_000_000_000_000_000,
        le=1_000_000_000_000_000,
        decimal_places=DECIMAL_PLACES,
        allow_inf_nan=False,
    ),
    PlainSerializer(_plain, return_type=str),
]
Minor = Annotated[int, Field(ge=-MAX_MINOR, le=MAX_MINOR)]


def check_logo(value: str | None) -> str | None:
    """Accept an embedded PNG or JPEG and nothing else.

    The logo becomes an <img src> in a browser running on our server. Any other
    value, such as an http address, would be fetched from inside our network on
    behalf of whoever sent it.
    """
    if not value:
        return None
    # Length first: the pattern and the decode should never see a huge string.
    if len(value) > MAX_LOGO_BYTES * 4 // 3 + 100:
        raise ValueError("Logo must be under 2 MB.")
    match = _LOGO.fullmatch(value)
    if match is None:
        raise ValueError("Logo must be a PNG or JPEG image.")
    try:
        data = base64.b64decode(match[2], validate=True)
    except binascii.Error as exc:
        raise ValueError("Logo must be a PNG or JPEG image.") from exc
    if len(data) > MAX_LOGO_BYTES:
        raise ValueError("Logo must be under 2 MB.")
    if not data.startswith(_MAGIC[match[1]]):
        raise ValueError("Logo must be a PNG or JPEG image.")
    return value


def check_payment_url(value: str) -> str:
    """An https address, or nothing.

    It is shown to other people as a button, so `javascript:` and the like must
    never get through, nor `https://paypal.com@evil.example`, which reads as one
    site and opens another.
    """
    value = value.strip()
    if not value:
        return ""
    message = "Payment link must be a full address starting with https://"
    if re.search(r"[\s<>\"'\\]", value) or not value.isprintable():
        raise ValueError(message)
    try:
        parts = urlsplit(value)
    except ValueError as exc:
        raise ValueError(message) from exc
    if parts.scheme != "https" or "." not in (parts.hostname or "") or "@" in parts.netloc:
        raise ValueError(message)
    return value


LANGUAGES = frozenset(
    json.loads(
        (Path(__file__).parent.parent / "templates/labels.json").read_text("utf-8")
    )["languages"]
)


class DocumentType(StrEnum):
    INVOICE = "invoice"
    QUOTE = "quote"
    CREDIT_NOTE = "credit_note"
    PURCHASE_ORDER = "purchase_order"


class AdjustmentType(StrEnum):
    NONE = "none"
    PERCENT = "percent"
    FLAT = "flat"


class Party(BaseModel):
    name: str = Field(default="", max_length=200)
    address: str = Field(default="", max_length=1000)
    email: str = Field(default="", max_length=320)
    phone: str = Field(default="", max_length=50)
    tax_number: str = Field(default="", max_length=100)


class LineItem(BaseModel):
    description: str = Field(default="", max_length=2000)
    quantity: Number = Decimal(1)
    rate_minor: Minor = 0  # unit price, minor units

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
    value: Number = Decimal(0)


class Invoice(BaseModel):
    """Any of the document types. Named for the one most people come for."""

    type: DocumentType = DocumentType.INVOICE
    # The language of the printed labels, not of what the user wrote.
    language: str = "en"
    number: str = Field(default="INV-0001", max_length=80)
    currency: str = Field(default="USD", pattern="^[A-Za-z]{3}$")
    issue_date: date | None = None
    due_date: date | None = None
    payment_terms: str = Field(default="", max_length=120)
    # The buyer's own reference for the purchase.
    po_number: str = Field(default="", max_length=80)

    sender: Party = Field(default_factory=Party)
    client: Party = Field(default_factory=Party)
    # Only when goods go somewhere other than the billing address.
    ship_to: str = Field(default="", max_length=1000)

    items: list[LineItem] = Field(default_factory=list, max_length=MAX_ITEMS)

    tax: Adjustment = Field(default_factory=Adjustment)
    discount: Adjustment = Field(default_factory=Adjustment)
    shipping_minor: Minor = 0
    amount_paid_minor: Minor = 0

    notes: str = Field(default="", max_length=5000)
    terms: str = Field(default="", max_length=5000)
    payment_url: str = Field(default="", max_length=500)
    logo_data_uri: str | None = None

    _check_payment_url = field_validator("payment_url")(check_payment_url)
    _check_logo = field_validator("logo_data_uri")(check_logo)

    @field_validator("language")
    @classmethod
    def _known_language(cls, v: str) -> str:
        if v not in LANGUAGES:
            raise ValueError("That language isn't available.")
        return v

    @field_validator("currency")
    @classmethod
    def _upper(cls, v: str) -> str:
        return v.upper()

    @model_validator(mode="after")
    def _amounts_stay_exact(self):
        """Each field is bounded, but quantity x rate, or tax as a percentage,
        can still multiply past what a BIGINT or a JavaScript number holds."""
        from app.services.totals import compute

        try:
            lines = sum(abs(item.amount_minor) for item in self.items)
            totals = compute(self).model_dump().values()
        except InvalidOperation:  # more digits than Decimal's own precision
            raise ValueError(_TOO_LARGE) from None
        if max(lines, *(abs(v) for v in totals)) > MAX_MINOR:
            raise ValueError(_TOO_LARGE)
        return self


class Totals(BaseModel):
    subtotal_minor: int
    discount_minor: int
    tax_minor: int
    shipping_minor: int
    total_minor: int
    amount_paid_minor: int
    balance_due_minor: int


class Template(StrEnum):
    CLASSIC = "classic"
    MODERN = "modern"
    MINIMAL = "minimal"


class Font(StrEnum):
    SANS = "sans"
    SERIF = "serif"
    MONO = "mono"


class Style(BaseModel):
    """How the invoice looks. The defaults are the free design."""

    template: Template = Template.CLASSIC
    # Strict because it is written into a stylesheet.
    accent: str = Field(default="#111113", pattern="^#[0-9a-fA-F]{6}$")
    font: Font = Font.SANS


PageSize = Annotated[str, Field(pattern="^(A4|Letter)$")]


class RenderRequest(BaseModel):
    invoice: Invoice
    page_size: PageSize = "A4"
    style: Style = Field(default_factory=Style)
