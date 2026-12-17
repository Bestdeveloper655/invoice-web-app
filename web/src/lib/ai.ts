import { call, request } from "./api";
import type { Invoice, LineItem } from "./invoice/types";

/** The wire shape: an invoice without the client-only `id` on each item. */
type ExtractedItem = Omit<LineItem, "id"> & { amount_minor?: number };
type ExtractedInvoice = Omit<Invoice, "items"> & { items: ExtractedItem[] };

export type ExtractResult = {
  invoice: ExtractedInvoice;
  /** How well the source supported the extraction. */
  confidence: "high" | "medium" | "low";
  /** Things the user should check before sending. */
  warnings: string[];
  /** "Net 30" as a number, when the source gave one. */
  days_to_pay: number | null;
  quota_remaining: number;
};

export type AiStatus = {
  configured: boolean;
  quota: number;
  quota_remaining: number;
  /** Free uses are for the life of the account. Pro's come back monthly. */
  quota_period: "lifetime" | "month";
  /** "Improve" and reminder drafts. The same allowance on Pro; Free has its own. */
  assist_quota: number;
  assist_remaining: number;
  max_upload_mb: number;
  max_text_chars: number;
};

export function fetchAiStatus(): Promise<AiStatus> {
  return request("/ai/status");
}

export function extractFromText(text: string): Promise<ExtractResult> {
  return request("/ai/extract", "POST", { text });
}

export async function extractFromFile(
  file: File,
  context: string,
): Promise<ExtractResult> {
  const form = new FormData();
  form.append("file", file);
  if (context.trim()) form.append("text", context.trim());
  // No Content-Type header — the browser sets it with the multipart boundary,
  // and overriding it produces a body the server cannot parse.
  const response = await call("/ai/extract-file", { method: "POST", body: form });
  return response.json();
}

/** Tidy up one line-item description. */
export function rewriteDescription(
  text: string,
): Promise<{ text: string; quota_remaining: number }> {
  return request("/ai/rewrite", "POST", { text });
}

/** Draft an email asking for payment. It is never sent from here. */
export function writeReminder(
  invoiceId: string,
  tone: "friendly" | "firm",
): Promise<{ subject: string; body: string; quota_remaining: number }> {
  return request("/ai/reminder", "POST", { invoice_id: invoiceId, tone });
}
