"""What a call cost, in dollars.

Prices are per million tokens, current as of 2026-11. They are recorded onto
each `ai_usage_log` row at call time rather than derived on read: model prices
change, and last month's spend must not move when they do.

An unknown model is priced at the most expensive rate we know rather than zero.
A new model id is a configuration change, and the failure mode of guessing low
is a bill nobody saw coming.
"""

from __future__ import annotations

from decimal import ROUND_HALF_UP, Decimal

# (input, output) USD per million tokens.
_PRICES: dict[str, tuple[Decimal, Decimal]] = {
    "claude-opus-5-5": (Decimal("4.00"), Decimal("20.00")),
    "claude-opus-5": (Decimal("5.00"), Decimal("25.00")),
    "claude-opus-4-8": (Decimal("5.00"), Decimal("25.00")),
    "claude-opus-4-7": (Decimal("5.00"), Decimal("25.00")),
    "claude-sonnet-5-5": (Decimal("2.00"), Decimal("10.00")),
    "claude-sonnet-5": (Decimal("2.00"), Decimal("10.00")),
    "claude-sonnet-4-6": (Decimal("3.00"), Decimal("15.00")),
    "claude-haiku-4-5": (Decimal("1.00"), Decimal("5.00")),
    "claude-fable-5": (Decimal("10.00"), Decimal("50.00")),
}

_FALLBACK = max(_PRICES.values(), key=lambda pair: pair[1])

_MILLION = Decimal(1_000_000)


def cost_usd(*, model: str, input_tokens: int, output_tokens: int) -> Decimal:
    """Cost of one call, rounded to the 6dp the ledger column holds."""
    price_in, price_out = _PRICES.get(model, _FALLBACK)
    total = (
        Decimal(input_tokens) * price_in + Decimal(output_tokens) * price_out
    ) / _MILLION
    return total.quantize(Decimal("0.000001"), rounding=ROUND_HALF_UP)


def is_known_model(model: str) -> bool:
    """False when the model has no published price here — the caller is being
    billed at the fallback rate and the price table needs updating."""
    return model in _PRICES
