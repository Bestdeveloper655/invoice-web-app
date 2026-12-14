"""Money handling.

All monetary amounts in this app are integers in an ISO 4217 currency's minor
units (cents, paisa, fils). Floats are never used for money — a preview and a
PDF that disagree by a cent is the worst bug this product can ship.
"""

from decimal import ROUND_HALF_UP, Decimal

# ISO 4217 exponents that aren't 2. Everything else defaults to 2.
# Mirrored by web/src/lib/invoice/money.ts.
_EXPONENTS = {
    **dict.fromkeys(
        "BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX VND VUV XAF XOF XPF".split(), 0
    ),
    **dict.fromkeys("BHD IQD JOD KWD LYD OMR TND".split(), 3),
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
