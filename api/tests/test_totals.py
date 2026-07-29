from decimal import Decimal

from app.schemas.invoice import Adjustment, AdjustmentType, Invoice, LineItem
from app.services.totals import compute


def percent(v: str) -> Adjustment:
    return Adjustment(type=AdjustmentType.PERCENT, value=Decimal(v))


def flat(v: int) -> Adjustment:
    return Adjustment(type=AdjustmentType.FLAT, value=Decimal(v))


def invoice(**kw) -> Invoice:
    """3 units at 5,000.00 -> subtotal 15,000.00 (1_500_000 minor)."""
    return Invoice(
        items=[LineItem(quantity=Decimal(3), rate_minor=500_000)], **kw
    )


def test_subtotal_sums_line_amounts():
    assert compute(invoice()).subtotal_minor == 1_500_000


def test_percent_tax():
    t = compute(invoice(tax=percent("17")))
    assert t.tax_minor == 255_000
    assert t.total_minor == 1_755_000


def test_flat_tax():
    t = compute(invoice(tax=flat(50_000)))
    assert t.tax_minor == 50_000
    assert t.total_minor == 1_550_000


def test_discount_applies_before_tax():
    t = compute(invoice(discount=percent("10"), tax=percent("17")))
    assert t.discount_minor == 150_000
    # 17% of 1_350_000, not of 1_500_000
    assert t.tax_minor == 229_500
    assert t.total_minor == 1_579_500


def test_discount_cannot_exceed_subtotal():
    t = compute(invoice(discount=flat(9_000_000)))
    assert t.discount_minor == 1_500_000
    assert t.total_minor == 0


def test_shipping_is_not_taxed():
    t = compute(invoice(tax=percent("17"), shipping_minor=100_000))
    assert t.tax_minor == 255_000
    assert t.total_minor == 1_855_000


def test_balance_due_subtracts_amount_paid():
    t = compute(invoice(amount_paid_minor=500_000))
    assert t.total_minor == 1_500_000
    assert t.balance_due_minor == 1_000_000


def test_overpayment_yields_negative_balance():
    t = compute(invoice(amount_paid_minor=2_000_000))
    assert t.balance_due_minor == -500_000


def test_line_amount_rounds_half_up():
    t = compute(Invoice(items=[LineItem(quantity=Decimal("0.5"), rate_minor=1)]))
    assert t.subtotal_minor == 1  # 0.5 -> 1, not 0


def test_percent_rounds_half_up():
    # 5% of 1_000_050 = 50_002.5 -> 50_003
    t = compute(
        Invoice(
            items=[LineItem(quantity=Decimal(1), rate_minor=1_000_050)],
            tax=percent("5"),
        )
    )
    assert t.tax_minor == 50_003


def test_fractional_quantity():
    t = compute(
        Invoice(items=[LineItem(quantity=Decimal("2.5"), rate_minor=100_000)])
    )
    assert t.subtotal_minor == 250_000


def test_empty_invoice_is_all_zero():
    t = compute(Invoice())
    assert t.subtotal_minor == 0
    assert t.total_minor == 0
    assert t.balance_due_minor == 0
