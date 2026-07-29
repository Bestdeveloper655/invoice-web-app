"""The totals engine — the single source of truth for every number on an invoice.

Ordering: discount applies to the subtotal, then tax is charged on the
discounted amount. This is the common convention, but it is a real business
decision — changing it changes the number on customers' invoices.
"""

from app.schemas.invoice import AdjustmentType, Invoice, Totals
from app.services.money import apply_percent


def compute(inv: Invoice) -> Totals:
    subtotal = sum(item.amount_minor for item in inv.items)

    discount = _resolve(inv.discount, base_minor=subtotal)
    discount = max(0, min(discount, subtotal))  # never negative, never past zero

    taxable = subtotal - discount
    tax = max(0, _resolve(inv.tax, base_minor=taxable))

    total = taxable + tax + inv.shipping_minor

    return Totals(
        subtotal_minor=subtotal,
        discount_minor=discount,
        tax_minor=tax,
        shipping_minor=inv.shipping_minor,
        total_minor=total,
        amount_paid_minor=inv.amount_paid_minor,
        balance_due_minor=total - inv.amount_paid_minor,
    )


def _resolve(adj, base_minor: int) -> int:
    if adj.type is AdjustmentType.PERCENT:
        return apply_percent(base_minor, adj.value)
    if adj.type is AdjustmentType.FLAT:
        return int(adj.value)
    return 0
