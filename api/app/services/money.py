"""Money handling.

All monetary amounts in this app are integers in an ISO 4217 currency's minor
units (cents, paisa, fils). Floats are never used for money — a preview and a
PDF that disagree by a cent is the worst bug this product can ship.
"""

from decimal import ROUND_HALF_UP, Decimal

# ISO 4217 exponents that aren't 2. Everything else defaults to 2.
_EXPONENTS = {
    "JPY": 0,
    "KRW": 0,
    "VND": 0,
    "CLP": 0,
    "ISK": 0,
    "PYG": 0,
    "UGX": 0,
    "RWF": 0,
    "XAF": 0,
    "XOF": 0,
    "XPF": 0,
    "KMF": 0,
    "DJF": 0,
    "BHD": 3,
    "IQD": 3,
    "JOD": 3,
    "KWD": 3,
    "LYD": 3,
    "OMR": 3,
    "TND": 3,
}


def exponent(currency: str) -> int:
    return _EXPONENTS.get(currency.upper(), 2)


def to_minor(amount: Decimal, currency: str) -> int:
    """Major units -> minor units, half-up."""
    factor = Decimal(10) ** exponent(currency)
    return _round(amount * factor)


def format_amount(minor: int, currency: str) -> str:
    """Minor units -> a display string, e.g. 150000 PKR -> '1,500.00'."""
    exp = exponent(currency)
    sign = "-" if minor < 0 else ""
    if exp == 0:
        return f"{sign}{abs(minor):,}"
    major, frac = divmod(abs(minor), 10**exp)
    return f"{sign}{major:,}.{frac:0{exp}d}"


def apply_percent(base_minor: int, percent: Decimal) -> int:
    """A percentage of a minor-unit amount, rounded half-up."""
    return _round(Decimal(base_minor) * percent / Decimal(100))


def _round(value: Decimal) -> int:
    return int(value.quantize(Decimal(1), rounding=ROUND_HALF_UP))
