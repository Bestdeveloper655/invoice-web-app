"""Tests for AI invoice extraction.

No network: the model response is supplied directly. What matters here is the
conversion layer — a model returns "$1,250.00" and a currency code, and this
code has to turn that into integer minor units without ever letting a bad
value through as a plausible number.
"""

from __future__ import annotations

import base64
import json
from decimal import Decimal

import pytest

from app.schemas.invoice import AdjustmentType
from app.services.ai.extract import (
    _content_blocks,
    _decimal,
    _parse_invoice,
    _to_invoice,
)
from app.services.ai.pricing import cost_usd, is_known_model
from app.services.ai.schema import INVOICE_EXTRACTION_SCHEMA


def raw(**overrides) -> dict:
    """A complete model response, as structured outputs guarantees it."""
    base = {
        "number": "INV-001",
        "currency": "USD",
        "issue_date": "2026-07-01",
        "due_date": "2026-07-31",
        "payment_terms": "Net 30",
        "days_to_pay": "30",
        "sender": {
            "name": "Techorphic",
            "address": "Lahore",
            "email": "",
            "phone": "",
            "tax_number": "",
        },
        "client": {
            "name": "Malik Traders",
            "address": "",
            "email": "",
            "phone": "",
            "tax_number": "",
        },
        "items": [{"description": "Consulting", "quantity": "3", "rate": "150.00"}],
        "tax": {"type": "none", "value": "0"},
        "discount": {"type": "none", "value": "0"},
        "shipping": "0",
        "amount_paid": "0",
        "notes": "",
        "terms": "",
        "confidence": "high",
        "warnings": [],
    }
    base.update(overrides)
    return base


class TestMoneyConversion:
    def test_decimal_strings_become_minor_units(self):
        invoice, _ = _to_invoice(raw())
        assert invoice.items[0].rate_minor == 15000  # $150.00
        assert invoice.items[0].quantity == Decimal(3)
        assert invoice.items[0].amount_minor == 45000  # 3 x $150.00

    def test_currency_exponent_is_respected(self):
        """JPY has no minor unit — 1500 yen is 1500, not 150000."""
        invoice, _ = _to_invoice(
            raw(
                currency="JPY",
                items=[{"description": "Work", "quantity": "1", "rate": "1500"}],
            )
        )
        assert invoice.items[0].rate_minor == 1500

    def test_three_decimal_currency(self):
        """BHD has three. Getting this wrong is a 10x billing error."""
        invoice, _ = _to_invoice(
            raw(
                currency="BHD",
                items=[{"description": "Work", "quantity": "1", "rate": "1.500"}],
            )
        )
        assert invoice.items[0].rate_minor == 1500

    def test_percent_tax_stays_a_percentage(self):
        invoice, _ = _to_invoice(raw(tax={"type": "percent", "value": "17"}))
        assert invoice.tax.type is AdjustmentType.PERCENT
        assert invoice.tax.value == Decimal(17)

    def test_flat_tax_becomes_minor_units(self):
        """A flat adjustment is money and must be converted; a percentage is
        not. Conflating them makes 17% become 1700% or $0.17."""
        invoice, _ = _to_invoice(raw(tax={"type": "flat", "value": "25.50"}))
        assert invoice.tax.type is AdjustmentType.FLAT
        assert invoice.tax.value == Decimal(2550)

    def test_zero_valued_adjustment_is_treated_as_absent(self):
        invoice, _ = _to_invoice(raw(tax={"type": "percent", "value": "0"}))
        assert invoice.tax.type is AdjustmentType.NONE


class TestDecimalParsing:
    @pytest.mark.parametrize(
        "text, expected",
        [
            ("150.00", Decimal("150.00")),
            ("1250", Decimal(1250)),
            ("$1,250.00", Decimal("1250.00")),  # prompt says not to, but tolerate it
            ("  42.5  ", Decimal("42.5")),
            ("-30.00", Decimal("-30.00")),
            ("(30.00)", Decimal("-30.00")),  # accountancy negative
            ("USD 99.99", Decimal("99.99")),
        ],
    )
    def test_tolerates_formatting_the_prompt_forbade(self, text, expected):
        assert _decimal(text) == expected

    @pytest.mark.parametrize("text", ["", "   ", "n/a", "unknown", ".", None])
    def test_unparseable_returns_none_rather_than_zero(self, text):
        """None means 'absent'; zero would be a number the user might trust."""
        assert _decimal(text) is None

    def test_numeric_types_pass_through(self):
        assert _decimal(150) == Decimal(150)


@pytest.mark.parametrize(
    "said, days",
    [("30", 30), ("0", 0), ("", None), ("thirty", None), ("-5", None), ("99999", None)],
)
def test_days_to_pay(said, days):
    reply = json.dumps(raw(days_to_pay=said))
    assert _parse_invoice(reply)[3] == days


class TestDefensiveParsing:
    def test_bad_date_is_dropped_and_flagged(self):
        """An unparseable date must not become today's date silently."""
        invoice, warnings = _to_invoice(raw(issue_date="July 4th"))
        assert invoice.issue_date is None
        assert any("issue date" in w for w in warnings)

    def test_bad_currency_falls_back_and_warns(self):
        invoice, warnings = _to_invoice(raw(currency="dollars"))
        assert invoice.currency == "USD"
        assert any("currency" in w.lower() for w in warnings)

    def test_currency_is_uppercased(self):
        invoice, _ = _to_invoice(raw(currency="eur"))
        assert invoice.currency == "EUR"

    def test_entirely_empty_line_items_are_dropped(self):
        invoice, _ = _to_invoice(
            raw(items=[{"description": "", "quantity": "", "rate": ""}])
        )
        assert invoice.items == []

    def test_item_with_description_but_no_price_is_kept(self):
        """A line the user can price themselves beats a line silently deleted."""
        invoice, _ = _to_invoice(
            raw(items=[{"description": "Site visit", "quantity": "", "rate": ""}])
        )
        assert len(invoice.items) == 1
        assert invoice.items[0].rate_minor == 0
        assert invoice.items[0].quantity == Decimal(1)

    def test_malformed_party_does_not_raise(self):
        invoice, _ = _to_invoice(raw(sender="Techorphic"))
        assert invoice.sender.name == ""

    def test_model_warnings_are_carried_through(self):
        invoice, warnings = _to_invoice(raw(warnings=["The total was smudged."]))
        assert "The total was smudged." in warnings

    def test_blank_model_warnings_are_dropped(self):
        _, warnings = _to_invoice(raw(warnings=["", "   ", "real"]))
        assert warnings == ["real"]


class TestContentBlocks:
    def test_text_only_sends_one_block(self):
        blocks = _content_blocks(text="3 hours consulting at $150", upload=None)
        assert len(blocks) == 1
        assert blocks[0]["type"] == "text"
        assert "3 hours consulting" in blocks[0]["text"]

    def test_pdf_becomes_a_document_block_before_the_text(self):
        """Documents must precede the instruction referring to them."""
        blocks = _content_blocks(text=None, upload=(b"%PDF-1.4", "application/pdf"))
        assert [b["type"] for b in blocks] == ["document", "text"]
        assert blocks[0]["source"]["media_type"] == "application/pdf"

    def test_image_becomes_an_image_block(self):
        blocks = _content_blocks(text=None, upload=(b"\x89PNG", "image/png"))
        assert blocks[0]["type"] == "image"
        assert blocks[0]["source"]["media_type"] == "image/png"

    def test_upload_is_base64_without_newlines(self):
        """Line-wrapped base64 is rejected by the API."""
        payload = b"x" * 500
        blocks = _content_blocks(text=None, upload=(payload, "image/png"))
        encoded = blocks[0]["source"]["data"]
        assert "\n" not in encoded
        assert base64.standard_b64decode(encoded) == payload

    def test_text_alongside_a_file_is_passed_as_context(self):
        blocks = _content_blocks(text="ignore page 2", upload=(b"%PDF", "application/pdf"))
        assert "ignore page 2" in blocks[-1]["text"]


class TestPricing:
    def test_cost_is_computed_per_million_tokens(self):
        # Opus 5: $5/M in, $25/M out.
        cost = cost_usd(model="claude-opus-5", input_tokens=1_000_000, output_tokens=0)
        assert cost == Decimal("5.000000")

    def test_input_and_output_are_priced_separately(self):
        cost = cost_usd(model="claude-opus-5", input_tokens=2000, output_tokens=1000)
        assert cost == Decimal("0.035000")  # 0.01 + 0.025

    def test_unknown_model_is_priced_at_the_highest_known_rate(self):
        """Guessing low means a bill nobody saw coming."""
        assert not is_known_model("claude-something-new")
        unknown = cost_usd(
            model="claude-something-new", input_tokens=0, output_tokens=1_000_000
        )
        cheapest = cost_usd(
            model="claude-haiku-4-5", input_tokens=0, output_tokens=1_000_000
        )
        assert unknown > cheapest

    def test_configured_model_has_a_published_price(self):
        """Guards against the default drifting to a model priced by fallback."""
        from app.config import settings

        assert is_known_model(settings.ai_model), settings.ai_model


class TestExtractionSchema:
    def test_schema_is_strict(self):
        """Structured outputs requires additionalProperties: false throughout."""

        def walk(node):
            if isinstance(node, dict):
                if node.get("type") == "object":
                    assert node.get("additionalProperties") is False
                    assert "required" in node
                for value in node.values():
                    walk(value)
            elif isinstance(node, list):
                for value in node:
                    walk(value)

        walk(INVOICE_EXTRACTION_SCHEMA)

    def test_every_property_is_required(self):
        """Structured outputs cannot express 'optional' — absence is modelled as
        an empty string, so every key must be present."""
        props = set(INVOICE_EXTRACTION_SCHEMA["properties"])
        assert props == set(INVOICE_EXTRACTION_SCHEMA["required"])

    def test_schema_is_json_serialisable(self):
        json.dumps(INVOICE_EXTRACTION_SCHEMA)

    def test_no_computed_money_field_is_requested(self):
        """Asking for a line total invites a third number that disagrees with
        the quantity and rate it is supposed to be derived from."""
        item = INVOICE_EXTRACTION_SCHEMA["properties"]["items"]["items"]
        assert set(item["properties"]) == {"description", "quantity", "rate"}
