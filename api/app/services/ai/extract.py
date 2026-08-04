"""Turn a description, a photo, or a PDF into a draft invoice.

The model's job is reading, not arithmetic. It returns decimal strings exactly
as they appear on the page; this module converts them to the integer minor
units the rest of the system uses, and `services/totals.py` computes the totals.
Asking a model to sum a column is asking for a number that looks right and
occasionally isn't — and unlike a misread address, a wrong total is something
the user is likely to trust.

Everything here is best-effort by design: a field that cannot be parsed is
dropped rather than raising, because a draft missing a due date is useful and a
500 is not. What was dropped comes back in `warnings`, so the user is told.
"""

from __future__ import annotations

import base64
import json
import logging
from datetime import date
from decimal import Decimal, InvalidOperation

import anthropic

from app.config import settings
from app.schemas.invoice import (
    Adjustment,
    AdjustmentType,
    Invoice,
    LineItem,
    Party,
)
from app.services.ai.schema import INVOICE_EXTRACTION_SCHEMA
from app.services.money import to_minor

logger = logging.getLogger(__name__)

SYSTEM_PROMPT = """\
You extract invoice data from documents and descriptions.

Transcribe what is there. Do not compute totals, do not tidy up wording, and do \
not fill a blank field with a plausible value — a blank the user can fill beats \
a guess they will not think to check. Leave a field empty when the source does \
not give it.

Money is a decimal string with no currency symbol and no thousands separators. \
Read the document's own conventions rather than assuming: 1.234,56 is one \
thousand two hundred thirty-four and fifty-six hundredths where a comma is the \
decimal mark, and dates written 03/04 are ambiguous — infer the order from \
other dates on the page if you can, and say so in warnings if you cannot.

When the input is a free-text description rather than a document, build the \
line items it describes and leave everything it does not mention empty.

Put anything the user should verify in warnings: figures you could not read, \
dates you had to infer, a stated total that disagrees with the line items. \
Warnings are for doubt, not for narrating what you extracted.
"""

# Formats the API accepts as images. Anything else must arrive as a PDF.
_IMAGE_TYPES = {"image/jpeg", "image/png", "image/gif", "image/webp"}
_PDF_TYPE = "application/pdf"
SUPPORTED_UPLOAD_TYPES = _IMAGE_TYPES | {_PDF_TYPE}


class AiNotConfigured(RuntimeError):
    """No API key. Raised at call time so the app still boots without one."""


class ExtractionFailed(RuntimeError):
    """The model call failed, or returned something unusable."""


def _client() -> anthropic.AsyncAnthropic:
    if not settings.anthropic_api_key:
        raise AiNotConfigured("ANTHROPIC_API_KEY is not set")
    return anthropic.AsyncAnthropic(
        api_key=settings.anthropic_api_key,
        timeout=settings.ai_timeout_seconds,
    )


def _content_blocks(
    *, text: str | None, upload: tuple[bytes, str] | None
) -> list[dict]:
    """Build the user turn. Document first, then the instruction.

    Order matters: the API's own guidance is to put documents before the text
    that refers to them, and extraction quality is measurably better that way.
    """
    blocks: list[dict] = []

    if upload is not None:
        data, media_type = upload
        encoded = base64.standard_b64encode(data).decode()
        if media_type == _PDF_TYPE:
            blocks.append(
                {
                    "type": "document",
                    "source": {
                        "type": "base64",
                        "media_type": _PDF_TYPE,
                        "data": encoded,
                    },
                }
            )
        else:
            blocks.append(
                {
                    "type": "image",
                    "source": {
                        "type": "base64",
                        "media_type": media_type,
                        "data": encoded,
                    },
                }
            )

    if upload is not None and text:
        instruction = (
            "Extract the invoice from this document. Additional context from "
            f"the user: {text}"
        )
    elif upload is not None:
        instruction = "Extract the invoice from this document."
    else:
        instruction = (
            "Build an invoice from this description:\n\n"
            f"{text}"  # type: ignore[str-bytes-safe]
        )

    blocks.append({"type": "text", "text": instruction})
    return blocks


class ExtractionResult:
    """A draft invoice plus what the model was unsure about."""

    def __init__(
        self,
        *,
        invoice: Invoice,
        confidence: str,
        warnings: list[str],
        input_tokens: int,
        output_tokens: int,
    ) -> None:
        self.invoice = invoice
        self.confidence = confidence
        self.warnings = warnings
        self.input_tokens = input_tokens
        self.output_tokens = output_tokens


async def extract_invoice(
    *, text: str | None = None, upload: tuple[bytes, str] | None = None
) -> ExtractionResult:
    """Read an invoice out of a description, an image, or a PDF."""
    if not text and upload is None:
        raise ExtractionFailed("Provide a description or a file.")

    client = _client()

    try:
        response = await client.messages.create(
            model=settings.ai_model,
            max_tokens=settings.ai_max_tokens,
            system=SYSTEM_PROMPT,
            output_config={
                "format": {
                    "type": "json_schema",
                    "schema": INVOICE_EXTRACTION_SCHEMA,
                }
            },
            messages=[
                {"role": "user", "content": _content_blocks(text=text, upload=upload)}
            ],
        )
    except anthropic.APIStatusError as exc:
        logger.warning("Claude returned %s: %s", exc.status_code, exc.message)
        raise ExtractionFailed(_friendly_error(exc)) from exc
    except anthropic.APIConnectionError as exc:
        raise ExtractionFailed("Could not reach the AI service. Try again.") from exc

    # A refusal is a successful HTTP response with no content, so this has to be
    # checked before touching `content` — indexing it would IndexError.
    if response.stop_reason == "refusal":
        raise ExtractionFailed(
            "The AI declined to process this document. If it is an ordinary "
            "invoice, please report it — otherwise enter the details manually."
        )

    payload = next((b.text for b in response.content if b.type == "text"), None)
    if not payload:
        raise ExtractionFailed("The AI returned an empty response. Try again.")

    try:
        raw = json.loads(payload)
    except json.JSONDecodeError as exc:  # pragma: no cover - schema prevents this
        raise ExtractionFailed("The AI returned malformed data.") from exc

    invoice, warnings = _to_invoice(raw)
    return ExtractionResult(
        invoice=invoice,
        confidence=str(raw.get("confidence") or "medium"),
        warnings=warnings,
        input_tokens=response.usage.input_tokens,
        output_tokens=response.usage.output_tokens,
    )


def _friendly_error(exc: anthropic.APIStatusError) -> str:
    """Turn an API failure into something a user can act on.

    The distinction that matters is whose problem it is: credentials, credit,
    and rate limits are the operator's and the user can only wait, while an
    oversized or unreadable upload is theirs and they can fix it. Telling a
    user to "check the file" when the real cause is an unfunded account sends
    them to re-scan a document that was never the problem.
    """
    message = (getattr(exc, "message", "") or "").lower()

    # Arrives as a 400, so it must be matched before the generic 400 branch —
    # otherwise a billing problem reads as a bad upload.
    if "credit balance" in message or "billing" in message:
        return (
            "The AI service account is out of credit. This is our problem, not "
            "yours — please let us know."
        )
    if exc.status_code == 401:
        return "The AI service rejected our credentials. This is our problem, not yours."
    if exc.status_code == 429:
        return "The AI service is busy right now. Try again in a moment."
    if exc.status_code == 413:
        return "That file is too large for the AI to read. Try a smaller one."
    if exc.status_code >= 500:
        return "The AI service is having trouble. Try again shortly."
    return "The AI could not read that. Check the file and try again."


def _to_invoice(raw: dict) -> tuple[Invoice, list[str]]:
    """Convert the model's decimal strings into a validated Invoice."""
    warnings = [str(w) for w in (raw.get("warnings") or []) if str(w).strip()]

    currency = (str(raw.get("currency") or "").strip() or "USD").upper()
    if len(currency) != 3:
        warnings.append(f"Could not read the currency ({currency!r}); assumed USD.")
        currency = "USD"

    items: list[LineItem] = []
    for entry in raw.get("items") or []:
        rate = _decimal(entry.get("rate"))
        quantity = _decimal(entry.get("quantity"))
        description = str(entry.get("description") or "").strip()
        if rate is None and quantity is None and not description:
            continue
        items.append(
            LineItem(
                description=description,
                quantity=quantity if quantity is not None else Decimal(1),
                rate_minor=to_minor(rate, currency) if rate is not None else 0,
            )
        )

    invoice = Invoice(
        number=str(raw.get("number") or "").strip(),
        currency=currency,
        issue_date=_date(raw.get("issue_date"), "issue date", warnings),
        due_date=_date(raw.get("due_date"), "due date", warnings),
        payment_terms=str(raw.get("payment_terms") or "").strip(),
        sender=_party(raw.get("sender")),
        client=_party(raw.get("client")),
        items=items,
        tax=_adjustment(raw.get("tax"), currency),
        discount=_adjustment(raw.get("discount"), currency),
        shipping_minor=_money(raw.get("shipping"), currency),
        amount_paid_minor=_money(raw.get("amount_paid"), currency),
        notes=str(raw.get("notes") or "").strip(),
        terms=str(raw.get("terms") or "").strip(),
    )
    return invoice, warnings


def _party(raw: object) -> Party:
    if not isinstance(raw, dict):
        return Party()
    return Party(
        name=str(raw.get("name") or "").strip(),
        address=str(raw.get("address") or "").strip(),
        email=str(raw.get("email") or "").strip(),
        phone=str(raw.get("phone") or "").strip(),
        tax_number=str(raw.get("tax_number") or "").strip(),
    )


def _adjustment(raw: object, currency: str) -> Adjustment:
    if not isinstance(raw, dict):
        return Adjustment()

    kind = str(raw.get("type") or "none").strip().lower()
    if kind not in {"percent", "flat"}:
        return Adjustment()

    value = _decimal(raw.get("value"))
    if value is None or value == 0:
        return Adjustment()

    # A percentage stays a percentage; a flat amount becomes minor units, since
    # that is what the totals engine expects for a flat adjustment.
    if kind == "percent":
        return Adjustment(type=AdjustmentType.PERCENT, value=value)
    return Adjustment(type=AdjustmentType.FLAT, value=Decimal(to_minor(value, currency)))


def _money(raw: object, currency: str) -> int:
    value = _decimal(raw)
    return to_minor(value, currency) if value is not None else 0


def _decimal(raw: object) -> Decimal | None:
    """Parse a number the model wrote, tolerating the formatting it shouldn't
    have used. The prompt asks for a bare decimal string; this copes when it
    sends '$1,250.00' anyway, because failing the whole extraction over a stray
    currency symbol would be a poor trade."""
    if raw is None:
        return None
    if isinstance(raw, (int, float)):
        return Decimal(str(raw))

    text = str(raw).strip()
    if not text:
        return None

    # Strip everything that isn't part of a number, then handle the sign
    # separately so a trailing minus or parenthesised negative still works.
    negative = text.startswith("-") or (text.startswith("(") and text.endswith(")"))
    cleaned = "".join(c for c in text if c.isdigit() or c == ".")
    if not cleaned or cleaned == ".":
        return None

    try:
        value = Decimal(cleaned)
    except InvalidOperation:
        return None
    return -value if negative else value


def _date(raw: object, label: str, warnings: list[str]) -> date | None:
    text = str(raw or "").strip()
    if not text:
        return None
    try:
        return date.fromisoformat(text)
    except ValueError:
        warnings.append(f"Could not read the {label} ({text!r}) — please set it.")
        return None
