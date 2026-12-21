import { detectCurrency } from "./currencies";
import { KINDS } from "./documents";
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

/** A date on the visitor's own calendar, counted from today. */
export function localDate({ days = 0, months = 0 } = {}): string {
  const d = new Date();
  if (months) {
    // The 1st first: setting the month on the 31st skips over a short one.
    const day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + months);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, last));
  }
  d.setDate(d.getDate() + days);
  // Local calendar date. toISOString() is UTC, which is still yesterday for the
  // first hours of the day anywhere east of Greenwich.
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** A date some days after another, both as YYYY-MM-DD. */
export function addDays(date: string, days: number): string {
  // In UTC throughout, so that a change of clocks can't lose a day.
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function blankInvoice(): Invoice {
  return {
    type: "invoice",
    language: "en",
    number: KINDS.invoice.firstNumber,
    currency: detectCurrency(),
    issue_date: localDate(),
    due_date: localDate({ days: 15 }),
    payment_terms: "",
    po_number: "",
    sender: { name: "", address: "", email: "", phone: "", tax_number: "" },
    client: { name: "", address: "", email: "", phone: "", tax_number: "" },
    ship_to: "",
    items: [blankLineItem()],
    tax: { type: "none", value: "0" },
    discount: { type: "none", value: "0" },
    shipping_minor: 0,
    amount_paid_minor: 0,
    notes: "",
    terms: "",
    payment_url: "",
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

/** The date "Net 30" or "Due on receipt" comes to, or null for any other wording. */
export function dueFromTerms(terms: string, issued: string | null): string | null {
  if (!issued) return null;
  if (/^due on receipt$/i.test(terms.trim())) return issued;
  const days = /^net\s*(\d{1,3})(?:\s*days)?$/i.exec(terms.trim())?.[1];
  return days ? addDays(issued, Number(days)) : null;
}
