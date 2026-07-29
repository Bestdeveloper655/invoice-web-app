"""API-level tests.

`/render` is exercised separately (it needs a live browser); these cover the
request/response contract that the frontend depends on.
"""

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.routers import pdf

SAMPLE = {
    "invoice": {
        "number": "INV-0042",
        "currency": "pkr",
        "items": [
            {"description": "Plumbing labour", "quantity": "3", "rate_minor": 500_000},
            {"description": "Materials", "quantity": "1", "rate_minor": 200_000},
        ],
        "tax": {"type": "percent", "value": "17"},
    }
}


def client() -> TestClient:
    # /totals needs no browser, so skip the lifespan that launches Chromium.
    bare = TestClient(app)
    bare.app.router.lifespan_context = _noop_lifespan
    return bare


def _noop_lifespan(app):
    from contextlib import asynccontextmanager

    @asynccontextmanager
    async def cm(_):
        yield

    return cm(app)


def test_totals_endpoint():
    with client() as c:
        r = c.post("/totals", json=SAMPLE)
    assert r.status_code == 200
    body = r.json()
    assert body["subtotal_minor"] == 1_700_000
    assert body["tax_minor"] == 289_000
    assert body["total_minor"] == 1_989_000
    assert body["balance_due_minor"] == 1_989_000


def test_currency_is_normalised_to_upper():
    from app.schemas.invoice import Invoice

    assert Invoice(currency="pkr").currency == "PKR"


def test_invalid_page_size_is_rejected():
    with client() as c:
        r = c.post("/totals", json={**SAMPLE, "page_size": "A3"})
    assert r.status_code == 422


@pytest.mark.parametrize(
    "number,expected",
    [
        ("INV-0042", "INV-0042"),
        ("../../etc/passwd", "etc_passwd"),
        ('inv"; rm -rf /', "inv___rm_-rf"),
        ("2026/07/INV 1", "2026_07_INV_1"),
        ("", "invoice"),
        ("...", "invoice"),
        ("ایک", "invoice"),
    ],
)
def test_filename_stem_is_safe(number, expected):
    assert pdf.safe_filename_stem(number) == expected


def test_filename_stem_is_length_capped():
    assert len(pdf.safe_filename_stem("A" * 500)) == 80
