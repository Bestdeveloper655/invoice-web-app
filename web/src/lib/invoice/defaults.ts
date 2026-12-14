import { detectCurrency } from "./currencies";
import { toMajorString, toMinor } from "./money";
import type { Adjustment, Invoice, LineItem } from "./types";

export function newId(): string {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2);
}

export function blankLineItem(): LineItem {
  return { id: newId(), description: "", quantity: "1", rate_minor: 0 };
}

function isoDate(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  // Local calendar date. toISOString() is UTC, which is still yesterday for the
  // first hours of the day anywhere east of Greenwich.
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function blankInvoice(): Invoice {
  return {
    number: "INV-0001",
    currency: detectCurrency(),
    issue_date: isoDate(),
    due_date: isoDate(15),
    payment_terms: "",
    sender: { name: "", address: "", email: "", phone: "", tax_number: "" },
    client: { name: "", address: "", email: "", phone: "", tax_number: "" },
    items: [blankLineItem()],
    tax: { type: "none", value: "0" },
    discount: { type: "none", value: "0" },
    shipping_minor: 0,
    amount_paid_minor: 0,
    notes: "",
    terms: "",
    logo_data_uri: null,
  };
}

/**
 * Change currency and keep the amounts people see.
 *
 * Amounts are stored in minor units, and how many of those make one unit
 * depends on the currency. Swapping only the code would turn 150.00 USD into
 * 15,000 JPY.
 */
export function withCurrency(invoice: Invoice, currency: string): Invoice {
  if (currency === invoice.currency) return invoice;
  const convert = (minor: number) =>
    toMinor(toMajorString(minor, invoice.currency), currency);
  const adjustment = (a: Adjustment): Adjustment =>
    a.type === "flat" ? { ...a, value: String(convert(Number(a.value) || 0)) } : a;

  return {
    ...invoice,
    currency,
    items: invoice.items.map((i) => ({ ...i, rate_minor: convert(i.rate_minor) })),
    tax: adjustment(invoice.tax),
    discount: adjustment(invoice.discount),
    shipping_minor: convert(invoice.shipping_minor),
    amount_paid_minor: convert(invoice.amount_paid_minor),
  };
}
