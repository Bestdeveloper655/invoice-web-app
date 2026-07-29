import { applyPercent, lineAmount } from "./money";
import type { Adjustment, Invoice, Totals } from "./types";

/**
 * The totals engine — mirrors api/app/services/totals.py.
 *
 * This runs client-side so the preview updates instantly as you type. The
 * server remains the authority: `POST /totals` recomputes with the same rules,
 * and the PDF is always rendered from the server's numbers.
 *
 * Ordering: discount applies to the subtotal, then tax is charged on the
 * discounted amount. Change this and the number on real invoices changes —
 * keep it in step with the Python.
 */
export function computeTotals(invoice: Invoice): Totals {
  const subtotal = invoice.items.reduce(
    (sum, item) => sum + lineAmount(item.quantity, item.rate_minor),
    0,
  );

  let discount = resolve(invoice.discount, subtotal);
  discount = Math.max(0, Math.min(discount, subtotal));

  const taxable = subtotal - discount;
  const tax = Math.max(0, resolve(invoice.tax, taxable));

  const total = taxable + tax + invoice.shipping_minor;

  return {
    subtotal_minor: subtotal,
    discount_minor: discount,
    tax_minor: tax,
    shipping_minor: invoice.shipping_minor,
    total_minor: total,
    amount_paid_minor: invoice.amount_paid_minor,
    balance_due_minor: total - invoice.amount_paid_minor,
  };
}

function resolve(adjustment: Adjustment, baseMinor: number): number {
  if (adjustment.type === "percent") {
    return applyPercent(baseMinor, adjustment.value);
  }
  if (adjustment.type === "flat") {
    return Math.trunc(Number(adjustment.value) || 0);
  }
  return 0;
}
