"""The kinds of document, and the words printed on them.

An invoice, quote, credit note and purchase order are the same thing with
different labels, numbering and statuses, so they share one table, one editor
and one template. What differs is here and in templates/labels.json.
"""

from __future__ import annotations

import json
from pathlib import Path

from app.schemas.invoice import DocumentType

_DATA = json.loads(
    (Path(__file__).parent.parent / "templates/labels.json").read_text("utf-8")
)
_LANGUAGES: dict[str, dict[str, str]] = _DATA["languages"]

FIRST_NUMBER = {
    DocumentType.INVOICE: "INV-0001",
    DocumentType.QUOTE: "QUO-0001",
    DocumentType.CREDIT_NOTE: "CN-0001",
    DocumentType.PURCHASE_ORDER: "PO-0001",
}

STATUSES = {
    DocumentType.INVOICE: ("draft", "sent", "paid"),
    DocumentType.QUOTE: ("draft", "sent", "accepted", "declined"),
    DocumentType.CREDIT_NOTE: ("draft", "sent"),
    DocumentType.PURCHASE_ORDER: ("draft", "sent", "accepted", "declined"),
}

# What each kind can be turned into.
CONVERSIONS = {
    DocumentType.QUOTE: DocumentType.INVOICE,
    DocumentType.INVOICE: DocumentType.CREDIT_NOTE,
}


def labels(language: str, kind: DocumentType) -> dict[str, str | None]:
    """Every label in one language, plus the ones that depend on the kind:
    `title`, `party` (who it is addressed to) and `date` (its second date)."""
    words = _LANGUAGES[language]
    date_key = _DATA["date"][kind]
    return {
        **words,
        "title": words[kind],
        "party": words[_DATA["party"][kind]],
        "date": words[date_key] if date_key else None,
    }


def language_name(code: str) -> str:
    return f"{_LANGUAGES[code]['name']} ({code})"


def name_of(kind: DocumentType) -> str:
    """In English and lower case, for our own emails and messages."""
    return _LANGUAGES["en"][kind].lower()
