"""The JSON schema Claude fills in when extracting an invoice.

Deliberately *not* generated from `schemas/invoice.Invoice`. The two describe
different things: `Invoice` is what the editor round-trips, this is what a model
can honestly read off a document. The differences are the point —

* **Money is a decimal string, not minor units.** A model reading "$1,250.00"
  should write "1250.00" and not be asked to also know that USD has two decimal
  places and therefore means 125000. Currency exponents live in `money.py`;
  conversion happens on our side, where it is testable.
* **Computed fields are absent.** `amount_minor` is derived from quantity and
  rate; asking for it invites a third number that disagrees with the other two.
* **Everything is optional.** A photographed receipt often has no invoice
  number, no due date, and no client address. Requiring them would force the
  model to invent them, and an invented client address is worse than a blank
  one — the user cannot tell it is wrong.

Structured outputs constrain generation to this shape, so the response parses
by construction. Every field still passes through Pydantic afterwards: the
schema guarantees shape, not sanity.
"""

from __future__ import annotations

_PARTY = {
    "type": "object",
    "properties": {
        "name": {"type": "string", "description": "Business or person name."},
        "address": {
            "type": "string",
            "description": "Full address as written, newlines between lines.",
        },
        "email": {"type": "string"},
        "phone": {"type": "string"},
        "tax_number": {
            "type": "string",
            "description": "VAT/GST/ABN or other tax registration number.",
        },
    },
    "required": ["name", "address", "email", "phone", "tax_number"],
    "additionalProperties": False,
}

_ADJUSTMENT = {
    "type": "object",
    "properties": {
        "type": {
            "type": "string",
            "enum": ["none", "percent", "flat"],
            "description": (
                "'percent' when the document states a rate (e.g. 'VAT 20%'), "
                "'flat' when it states only a money amount, 'none' if absent."
            ),
        },
        "value": {
            "type": "string",
            "description": (
                "The percentage as a plain number ('20' for 20%), or the money "
                "amount as a decimal string. '0' when type is 'none'."
            ),
        },
    },
    "required": ["type", "value"],
    "additionalProperties": False,
}

INVOICE_EXTRACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "number": {
            "type": "string",
            "description": "Invoice number exactly as printed. Empty if absent.",
        },
        "currency": {
            "type": "string",
            "description": (
                "ISO 4217 code, uppercase — USD, EUR, GBP, PKR, JPY. Infer from "
                "the symbol when no code is printed; empty if truly unclear."
            ),
        },
        "issue_date": {
            "type": "string",
            "description": (
                "ISO 8601 (YYYY-MM-DD). Convert from whatever format is "
                "printed. Empty if absent — never guess today's date."
            ),
        },
        "due_date": {
            "type": "string",
            "description": "ISO 8601 (YYYY-MM-DD). Empty if absent.",
        },
        "payment_terms": {
            "type": "string",
            "description": "e.g. 'Net 30', 'Due on receipt'. Empty if absent.",
        },
        "days_to_pay": {
            "type": "string",
            "description": (
                "How many days the customer has to pay, when stated: '30' for "
                "'Net 30' or 'due in 30 days', '0' for 'due on receipt'. Empty if "
                "not stated. Do not work out the due date from it."
            ),
        },
        "sender": _PARTY,
        "client": _PARTY,
        "items": {
            "type": "array",
            "description": (
                "One entry per billable line. For free text like '3 hours at "
                "$150', quantity is 3 and rate is 150.00."
            ),
            "items": {
                "type": "object",
                "properties": {
                    "description": {"type": "string"},
                    "quantity": {
                        "type": "string",
                        "description": "Decimal string. '1' when unstated.",
                    },
                    "rate": {
                        "type": "string",
                        "description": (
                            "Unit price as a decimal string, no symbol or "
                            "thousands separators: '1250.00', not '$1,250.00'. "
                            "If only a line total is shown, divide by quantity."
                        ),
                    },
                },
                "required": ["description", "quantity", "rate"],
                "additionalProperties": False,
            },
        },
        "tax": _ADJUSTMENT,
        "discount": _ADJUSTMENT,
        "shipping": {
            "type": "string",
            "description": "Shipping/delivery charge as a decimal string, '0' if none.",
        },
        "amount_paid": {
            "type": "string",
            "description": "Amount already paid as a decimal string, '0' if none.",
        },
        "notes": {"type": "string"},
        "terms": {"type": "string"},
        "confidence": {
            "type": "string",
            "enum": ["high", "medium", "low"],
            "description": (
                "How well the source supported this extraction. 'low' for a "
                "blurry photo, heavy guesswork, or a document that may not be "
                "an invoice at all."
            ),
        },
        "warnings": {
            "type": "array",
            "description": (
                "Anything the user should check: unreadable figures, ambiguous "
                "dates, totals that do not add up. Empty when the source was "
                "clear. Do not restate what was extracted."
            ),
            "items": {"type": "string"},
        },
    },
    "required": [
        "number",
        "currency",
        "issue_date",
        "due_date",
        "payment_terms",
        "days_to_pay",
        "sender",
        "client",
        "items",
        "tax",
        "discount",
        "shipping",
        "amount_paid",
        "notes",
        "terms",
        "confidence",
        "warnings",
    ],
    "additionalProperties": False,
}
