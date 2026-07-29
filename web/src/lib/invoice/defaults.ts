import { detectCurrency } from "./currencies";
import type { Invoice, LineItem } from "./types";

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
  return d.toISOString().slice(0, 10);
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
