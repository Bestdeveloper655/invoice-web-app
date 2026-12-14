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
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from typing import TypeVar

import anthropic

from app.config import settings
from app.schemas.invoice import (
    DECIMAL_PLACES,
    MAX_ITEMS,
    Adjustment,
    AdjustmentType,
    Invoice,
    LineItem,
    Party,
)
from app.services.ai.schema import INVOICE_EXTRACTION_SCHEMA
from app.services.money import to_minor

logger = logging.getLogger(__name__)

T = TypeVar("T")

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
Warnings are for doubt, not for narrating what you extracted. Something that is \
simply not mentioned is not a warning, because the user can see the blank field, \
and neither is a difference that comes from rounding to the smallest coin. The \
due date is worked out from days_to_pay afterwards, so do not warn that it is \
missing.
"""

# Formats the API accepts as images. Anything else must arrive as a PDF.
_IMAGE_TYPES = {"image/jpeg", "image/png", "image/gif", "image/webp"}
_PDF_TYPE = "application/pdf"
SUPPORTED_UPLOAD_TYPES = _IMAGE_TYPES | {_PDF_TYPE}


def sniff_type(data: bytes) -> str | None:
    """The media type the bytes actually are, from their signature."""
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith((b"GIF87a", b"GIF89a")):
        return "image/gif"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    # Some scanners write a few stray bytes before the header.
    if b"%PDF-" in data[:1024]:
        return _PDF_TYPE
    return None


class AiNotConfigured(RuntimeError):
    """No API key. Raised at call time so the app still boots without one."""


class ExtractionFailed(RuntimeError):
    """The model call failed, or returned something unusable.

    Carries what it cost: a response we could not use was still paid for.
    """

    def __init__(
        self, message: str, *, input_tokens: int = 0, output_tokens: int = 0
    ) -> None:
        super().__init__(message)
        self.input_tokens = input_tokens
        self.output_tokens = output_tokens


class _Unusable(ValueError):
    """The response was not what was asked for. Worth one more try."""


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
        days_to_pay: int | None = None,
        input_tokens: int,
        output_tokens: int,
    ) -> None:
        self.invoice = invoice
        self.confidence = confidence
        self.warnings = warnings
        self.days_to_pay = days_to_pay
        self.input_tokens = input_tokens
        self.output_tokens = output_tokens


async def extract_invoice(
    *, text: str | None = None, upload: tuple[bytes, str] | None = None
) -> ExtractionResult:
    """Read an invoice out of a description, an image, or a PDF."""
    if not text and upload is None:
        raise ExtractionFailed("Provide a description or a file.")

    raw, usage = await _ask(
        system=SYSTEM_PROMPT,
        content=_content_blocks(text=text, upload=upload),
        output_config={
            "format": {"type": "json_schema", "schema": INVOICE_EXTRACTION_SCHEMA}
        },
        parse=_parse_invoice,
    )
    invoice, warnings, confidence, days_to_pay = raw
    return ExtractionResult(
        invoice=invoice,
        confidence=confidence,
        warnings=warnings,
        days_to_pay=days_to_pay,
        input_tokens=usage.input_tokens,
        output_tokens=usage.output_tokens,
    )


REWRITE_PROMPT = """\
You rewrite a rough line-item description into one that belongs on a \
professional invoice. Keep the writer's language. Keep every fact, number and \
name they gave and add none: no invented quantities, materials, dates or \
results. Aim for one short phrase or sentence. Reply with the rewritten \
description only, with no quotes and no comment.
"""


REMINDER_PROMPT = """\
You write a short email asking a customer to pay an invoice, for the business \
that is owed the money to review and send themselves.

Use only the facts given. Do not invent late fees, interest, payment details, \
earlier conversations, or consequences. Mention that the invoice is attached \
only as something the sender can do. Write in the language given. Sign off with \
the sender's name if there is one.

Friendly: assume it was overlooked, and make it easy to reply. Firm: still \
polite, state plainly that it is overdue and ask for a payment date. If it is \
not due yet, write a courtesy note about the coming date whatever the tone.

Keep the body under 120 words, in plain text with blank lines between \
paragraphs.
"""

_REMINDER_SCHEMA = {
    "type": "object",
    "properties": {"subject": {"type": "string"}, "body": {"type": "string"}},
    "required": ["subject", "body"],
    "additionalProperties": False,
}


async def write_reminder(facts: dict[str, str]) -> tuple[tuple[str, str], Usage]:
    """Draft a payment reminder. Returns (subject, body)."""

    def parse(reply: str) -> tuple[str, str]:
        raw = json.loads(reply)
        if not isinstance(raw, dict):
            raise _Unusable("not an object")
        subject = " ".join(str(raw.get("subject") or "").split())
        body = str(raw.get("body") or "").strip()
        if not subject or not body:
            raise _Unusable("empty")
        return subject[:200], body[:5000]

    return await _ask(
        system=REMINDER_PROMPT,
        content=[{"type": "text", "text": json.dumps(facts, ensure_ascii=False)}],
        output_config={"format": {"type": "json_schema", "schema": _REMINDER_SCHEMA}},
        parse=parse,
    )


@dataclass
class Usage:
    input_tokens: int = 0
    output_tokens: int = 0


async def rewrite_description(text: str) -> tuple[str, Usage]:
    """Tidy one line-item description."""

    def parse(reply: str) -> str:
        cleaned = " ".join(reply.split()).strip("\"'")
        if not cleaned:
            raise _Unusable("empty")
        return cleaned[:2000]

    return await _ask(
        system=REWRITE_PROMPT,
        content=[{"type": "text", "text": text}],
        output_config=None,
        parse=parse,
    )


async def _ask(
    *,
    system: str,
    content: list[dict],
    output_config: dict | None,
    parse: Callable[[str], T],
) -> tuple[T, Usage]:
    """Call the model and parse its reply, retrying once if it is unusable.

    Only a bad reply is retried here. The SDK already retries connection
    failures and overload, and repeating a refusal or a rejected file would
    just pay for the same answer twice.
    """
    client = _client()
    usage = Usage()

    for attempt in (1, 2):
        try:
            response = await client.messages.create(
                model=settings.ai_model,
                max_tokens=settings.ai_max_tokens,
                system=system,
                messages=[{"role": "user", "content": content}],
                **({"output_config": output_config} if output_config else {}),
            )
        except anthropic.APIStatusError as exc:
            logger.warning("Claude returned %s: %s", exc.status_code, exc.message)
            raise _failed(_friendly_error(exc), usage) from exc
        except anthropic.APIConnectionError as exc:
            raise _failed("Could not reach the AI service. Try again.", usage) from exc

        usage.input_tokens += response.usage.input_tokens
        usage.output_tokens += response.usage.output_tokens

        # A refusal is a successful HTTP response with no content, so this has
        # to be checked before touching `content`.
        if response.stop_reason == "refusal":
            raise _failed(
                "The AI declined to process this. If it is an ordinary invoice, "
                "please report it. Otherwise enter the details manually.",
                usage,
            )
        if response.stop_reason == "max_tokens":
            raise _failed(
                "That invoice is too long for the AI to read in one go. Try a "
                "file with fewer pages.",
                usage,
            )

        reply = next((b.text for b in response.content if b.type == "text"), "")
        try:
            return parse(reply), usage
        except ValueError as exc:  # covers bad JSON and failed validation
            logger.warning("Unusable AI response on attempt %d: %s", attempt, exc)

    raise _failed("The AI could not make sense of that. Try rewording it.", usage)


def _failed(message: str, usage: Usage) -> ExtractionFailed:
    return ExtractionFailed(
        message, input_tokens=usage.input_tokens, output_tokens=usage.output_tokens
    )


def _parse_invoice(reply: str) -> tuple[Invoice, list[str], str, int | None]:
    raw = json.loads(reply)
    if not isinstance(raw, dict):
        raise _Unusable("not an object")
    invoice, warnings = _to_invoice(raw)
    days = str(raw.get("days_to_pay") or "").strip()
    return (
        invoice,
        warnings,
        str(raw.get("confidence") or "medium"),
        # Anything past three digits is a misread, not a payment term.
        int(days) if days.isascii() and days.isdigit() and len(days) <= 3 else None,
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
    if not (len(currency) == 3 and currency.isascii() and currency.isalpha()):
        warnings.append(f"Could not read the currency ({currency!r}); assumed USD.")
        currency = "USD"

    items: list[LineItem] = []
    for entry in raw.get("items") or []:
        rate = _decimal(entry.get("rate"))
        quantity = _decimal(entry.get("quantity"))
        description = _text(entry.get("description"), 2000)
        if rate is None and quantity is None and not description:
            continue
        items.append(
            LineItem(
                description=description,
                quantity=quantity if quantity is not None else Decimal(1),
                rate_minor=to_minor(rate, currency) if rate is not None else 0,
            )
        )

    if len(items) > MAX_ITEMS:
        warnings.append(
            f"Only the first {MAX_ITEMS} of {len(items)} line items were kept."
        )
        items = items[:MAX_ITEMS]

    invoice = Invoice(
        number=_text(raw.get("number"), 80),
        currency=currency,
        issue_date=_date(raw.get("issue_date"), "issue date", warnings),
        due_date=_date(raw.get("due_date"), "due date", warnings),
        payment_terms=_text(raw.get("payment_terms"), 120),
        sender=_party(raw.get("sender")),
        client=_party(raw.get("client")),
        items=items,
        tax=_adjustment(raw.get("tax"), currency),
        discount=_adjustment(raw.get("discount"), currency),
        shipping_minor=_money(raw.get("shipping"), currency),
        amount_paid_minor=_money(raw.get("amount_paid"), currency),
        notes=_text(raw.get("notes"), 5000),
        terms=_text(raw.get("terms"), 5000),
    )
    return invoice, warnings


def _text(raw: object, limit: int) -> str:
    """A string field, cut to what the invoice schema accepts."""
    return str(raw or "").strip()[:limit]


def _party(raw: object) -> Party:
    if not isinstance(raw, dict):
        return Party()
    return Party(
        name=_text(raw.get("name"), 200),
        address=_text(raw.get("address"), 1000),
        email=_text(raw.get("email"), 320),
        phone=_text(raw.get("phone"), 50),
        tax_number=_text(raw.get("tax_number"), 100),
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
    # A derived figure like 33.333333333 has more places than an invoice keeps.
    value = value.quantize(Decimal(1).scaleb(-DECIMAL_PLACES), rounding=ROUND_HALF_UP)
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
