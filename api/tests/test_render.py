"""The invoice document and the limits on what may go into it."""

from __future__ import annotations

import json
import time
from pathlib import Path

import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from app.auth.rate_limit import MemoryLimiter
from app.auth.security import hash_password, verify_password
from app.config import Settings
from app.pdf.renderer import on_accent, render_html
from app.schemas.invoice import MAX_LOGO_BYTES, DocumentType, Invoice, Style
from app.services.ai.extract import _to_invoice, sniff_type
from app.services.documents import labels
from app.services.invoices import increment
from tests.test_accounts_db import PNG
from tests.test_ai_extract import raw

_ROOT = Path(__file__).parent.parent


def test_the_web_preview_uses_the_same_stylesheet():
    web = _ROOT.parent / "web/src/styles/invoice.css"
    if not web.exists():
        pytest.skip("web app not checked out")
    assert web.read_text() == (_ROOT / "app/templates/invoice.css").read_text()


def test_the_web_preview_uses_the_same_labels():
    web = _ROOT.parent / "web/src/lib/invoice/labels.json"
    if not web.exists():
        pytest.skip("web app not checked out")
    assert web.read_text("utf-8") == (
        _ROOT / "app/templates/labels.json"
    ).read_text("utf-8")


def test_every_language_has_every_label():
    data = json.loads((_ROOT / "app/templates/labels.json").read_text("utf-8"))
    english = data["languages"]["en"].keys()
    for code, words in data["languages"].items():
        assert words.keys() == english, code
        assert all(words.values()), code
        for kind in DocumentType:
            assert labels(code, kind)["title"], (code, kind)


def test_documents_print_in_their_language_and_direction():
    html = render_html(Invoice(language="ur", type="quote", due_date="2027-01-01"))
    assert 'lang="ur" dir="rtl"' in html
    assert "کوٹیشن" in html
    assert "کارآمد تا" in html  # "valid until", not "due"


def test_ship_to_and_po_number_print_only_when_given():
    html = render_html(Invoice(ship_to="Warehouse 4\nLeeds", po_number="PO-778"))
    assert "Ship to" in html and "Warehouse 4" in html
    assert "PO number" in html and "PO-778" in html
    empty = render_html(Invoice())
    assert "Ship to" not in empty
    assert "PO number" not in empty


def test_only_an_invoice_shows_what_is_owed():
    assert "Balance due" in render_html(Invoice())
    assert "Balance due" not in render_html(Invoice(type="quote"))


def test_the_payment_link_shows_only_while_money_is_owed():
    unpaid = {
        "payment_url": "https://pay.example.com/a?b=1&c=2",
        "items": [{"rate_minor": 100}],
    }
    html = render_html(Invoice(**unpaid))
    assert 'href="https://pay.example.com/a?b=1&amp;c=2"' in html
    assert ">pay.example.com<" in html
    assert "Pay online" not in render_html(Invoice(**unpaid, amount_paid_minor=100))
    assert "Pay online" not in render_html(Invoice(**unpaid, type="quote"))


@pytest.mark.parametrize(
    "url",
    [
        "javascript:alert(1)",
        "http://pay.example.com",
        "https://paypal.com@evil.example/x",
        'https://x.example/"onmouseover="alert(1)',
        "https://x.example/\u202etxt",
        "https://localhost",
        "pay.example.com",
    ],
)
def test_unsafe_payment_links_are_refused(url):
    with pytest.raises(ValidationError):
        Invoice(payment_url=url)


def test_unknown_language_is_refused():
    with pytest.raises(ValidationError):
        Invoice(language="xx")


@pytest.mark.parametrize(
    "logo",
    [
        "http://169.254.169.254/latest/meta-data",
        "file:///etc/passwd",
        "data:image/svg+xml;base64,PHN2Zy8+",
        "data:text/html;base64,PGI+",
        "data:image/png;base64,bm90IGEgcG5n",  # says PNG, isn't
        PNG + '" onerror="alert(1)',
        "data:image/png;base64," + "A" * (MAX_LOGO_BYTES * 2),
    ],
)
def test_a_logo_must_be_an_embedded_image(logo):
    with pytest.raises(ValidationError):
        Invoice(logo_data_uri=logo)


def test_a_real_logo_is_accepted_and_empty_means_none():
    assert Invoice(logo_data_uri=PNG).logo_data_uri == PNG
    assert Invoice(logo_data_uri="").logo_data_uri is None


@pytest.mark.parametrize(
    "fields",
    [
        {"items": [{"quantity": "1000000000000000", "rate_minor": 9007199254740991}]},
        {"items": [{"quantity": "1000000", "rate_minor": 900719925474099}]},
        {"items": [{"quantity": "NaN"}]},
        {"items": [{"quantity": "Infinity"}]},
        {"items": [{}] * 201},
        {"currency": "ZZ!"},
        {"notes": "x" * 5001},
    ],
)
def test_unreasonable_invoices_are_a_validation_error(fields):
    with pytest.raises(ValidationError):
        Invoice(**fields)


def test_user_text_is_escaped():
    html = render_html(Invoice(notes="<script>alert(1)</script>"))
    assert "<script>" not in html


def test_made_with_line_is_optional():
    assert "Made with" in render_html(Invoice())
    assert "Made with" not in render_html(Invoice(), branded=False)


def test_accent_must_be_a_plain_colour():
    with pytest.raises(ValidationError):
        Style(accent="#fff;}body{display:none")
    assert on_accent("#ffffff") == "#111113"
    assert on_accent("#111113") == "#ffffff"


@pytest.mark.parametrize(
    "number, following",
    [
        ("INV-0009", "INV-0010"),
        ("INV-9999", "INV-10000"),
        ("2026/7", "2026/8"),
        ("ACME", "ACME-2"),
    ],
)
def test_number_sequences(number, following):
    assert increment(number) == following


def test_extraction_survives_oversized_and_overprecise_values():
    invoice, warnings = _to_invoice(
        raw(
            number="X" * 500,
            items=[{"description": "d", "quantity": "0.333333333333", "rate": "1"}]
            * 250,
        )
    )
    assert len(invoice.number) == 80
    assert len(invoice.items) == 200
    assert any("200 of 250" in w for w in warnings)


def test_file_signatures():
    assert sniff_type(b"%PDF-1.7") == "application/pdf"
    assert sniff_type(b"\xff\xd8\xff\xe0") == "image/jpeg"
    assert sniff_type(b"<html>") is None


def test_login_takes_as_long_for_an_unknown_account():
    real = hash_password("correct-horse")

    def fastest(stored):
        times = []
        for _ in range(5):
            start = time.perf_counter()
            assert verify_password("wrong", stored) is False
            times.append(time.perf_counter() - start)
        return min(times)

    assert fastest(None) > fastest(real) * 0.5


def test_memory_limiter():
    limiter = MemoryLimiter()
    for _ in range(3):
        limiter.check("a", 3)
    with pytest.raises(HTTPException):
        limiter.check("a", 3)
    limiter.check("b", 3)


class TestProductionSettings:
    def test_refuses_the_default_secret_on_https(self):
        with pytest.raises(ValidationError, match="JWT_SECRET"):
            Settings(
                _env_file=None, app_base_url="https://x.com", jwt_secret="change-me"
            )

    def test_cookies_are_secure_on_https_only(self):
        live = Settings(
            _env_file=None, app_base_url="https://x.com", jwt_secret="s" * 40
        )
        local = Settings(_env_file=None, app_base_url="http://localhost:3000")
        assert live.use_secure_cookies and not local.use_secure_cookies
