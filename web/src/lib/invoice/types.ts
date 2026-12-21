import { z } from "zod";

import { normalizeDecimal } from "./money";

/**
 * The invoice contract. This mirrors api/app/schemas/invoice.py exactly —
 * the two must stay in sync, since the same JSON crosses between them.
 *
 * Money is always an integer in the currency's minor units (cents, paisa,
 * fils). Never a float. Quantities and percentages are strings so decimal
 * precision survives the round trip.
 */

export const adjustmentTypeSchema = z.enum(["none", "percent", "flat"]);
export type AdjustmentType = z.infer<typeof adjustmentTypeSchema>;

export const partySchema = z.object({
  name: z.string().default(""),
  address: z.string().default(""),
  email: z.string().default(""),
  phone: z.string().default(""),
  tax_number: z.string().default(""),
});
export type Party = z.infer<typeof partySchema>;

export const lineItemSchema = z.object({
  id: z.string(),
  description: z.string().default(""),
  quantity: z.string().default("1"),
  rate_minor: z.number().int().default(0),
});
export type LineItem = z.infer<typeof lineItemSchema>;

export const adjustmentSchema = z.object({
  type: adjustmentTypeSchema.default("none"),
  value: z.string().default("0"),
});
export type Adjustment = z.infer<typeof adjustmentSchema>;

export const DOCUMENT_TYPES = [
  "invoice",
  "quote",
  "credit_note",
  "purchase_order",
] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

/** Any of the document types. Named for the one most people come for. */
export const invoiceSchema = z.object({
  type: z.enum(DOCUMENT_TYPES).default("invoice"),
  /** The language of the printed labels, not of what the user wrote. */
  language: z.string().default("en"),
  number: z.string().default("INV-0001"),
  currency: z.string().length(3).default("USD"),
  issue_date: z.string().nullable().default(null),
  due_date: z.string().nullable().default(null),
  payment_terms: z.string().default(""),
  po_number: z.string().default(""),

  sender: partySchema,
  client: partySchema,
  ship_to: z.string().default(""),

  items: z.array(lineItemSchema),

  tax: adjustmentSchema,
  discount: adjustmentSchema,
  shipping_minor: z.number().int().default(0),
  amount_paid_minor: z.number().int().default(0),

  notes: z.string().default(""),
  terms: z.string().default(""),
  payment_url: z.string().default(""),
  logo_data_uri: z.string().nullable().default(null),
});
export type Invoice = z.infer<typeof invoiceSchema>;

export type Totals = {
  subtotal_minor: number;
  discount_minor: number;
  tax_minor: number;
  shipping_minor: number;
  total_minor: number;
  amount_paid_minor: number;
  balance_due_minor: number;
};

export type PageSize = "A4" | "Letter";

/**
 * The wire shape the API expects. `id` is a client-only concern (React keys
 * and reordering), so it is dropped. Quantities and rates are free text while
 * being edited, so a cleared field is sent as the "0" the preview shows rather
 * than as an empty string the API would reject.
 */
export function toWireInvoice(invoice: Invoice) {
  const adjustment = (a: Adjustment) => ({ ...a, value: normalizeDecimal(a.value) });
  return {
    ...invoice,
    payment_url: invoice.payment_url.trim(),
    tax: adjustment(invoice.tax),
    discount: adjustment(invoice.discount),
    items: invoice.items.map(({ description, quantity, rate_minor }) => ({
      description,
      quantity: normalizeDecimal(quantity),
      rate_minor,
    })),
  };
}
