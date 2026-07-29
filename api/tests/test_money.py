from decimal import Decimal

import pytest

from app.services.money import apply_percent, exponent, format_amount, to_minor


@pytest.mark.parametrize(
    "currency,expected",
    [("USD", 2), ("PKR", 2), ("eur", 2), ("JPY", 0), ("KWD", 3)],
)
def test_exponent(currency, expected):
    assert exponent(currency) == expected


@pytest.mark.parametrize(
    "minor,currency,expected",
    [
        (150_000, "PKR", "1,500.00"),
        (0, "USD", "0.00"),
        (-2_550, "USD", "-25.50"),
        (1_234_567, "JPY", "1,234,567"),
        (1_234_567, "KWD", "1,234.567"),
        (5, "USD", "0.05"),
    ],
)
def test_format_amount(minor, currency, expected):
    assert format_amount(minor, currency) == expected


@pytest.mark.parametrize(
    "amount,currency,expected",
    [
        ("1500.00", "USD", 150_000),
        ("1500", "JPY", 1_500),
        ("1.005", "USD", 101),  # half-up, not banker's rounding
        ("1.2345", "KWD", 1_235),
    ],
)
def test_to_minor(amount, currency, expected):
    assert to_minor(Decimal(amount), currency) == expected


def test_apply_percent_rounds_half_up():
    assert apply_percent(1_000_050, Decimal(5)) == 50_003
    assert apply_percent(100, Decimal("0.5")) == 1  # 0.5 -> 1


def test_apply_percent_zero():
    assert apply_percent(150_000, Decimal(0)) == 0
