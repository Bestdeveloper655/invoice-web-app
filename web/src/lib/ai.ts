import { ApiError } from "./api";
import type { Invoice, LineItem } from "./invoice/types";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? "/api";

/** The wire shape: an invoice without the client-only `id` on each item. */
type ExtractedItem = Omit<LineItem, "id"> & { amount_minor?: number };
type ExtractedInvoice = Omit<Invoice, "items"> & { items: ExtractedItem[] };

export type ExtractResult = {
  invoice: ExtractedInvoice;
  /** How well the source supported the extraction. */
  confidence: "high" | "medium" | "low";
  /** Things the user should check before sending. */
  warnings: string[];
  quota_remaining: number;
};

export type AiStatus = {
  configured: boolean;
  model: string;
  monthly_quota: number;
  quota_remaining: number | null;
  max_upload_mb: number;
};

/** Null when signed out — the caller renders a sign-in prompt, not an error. */
export async function fetchAiStatus(): Promise<AiStatus | null> {
  const response = await fetch(`${API_BASE}/ai/status`, {
    credentials: "include",
  });
  if (response.status === 401) return null;
  if (!response.ok) throw new ApiError(await describe(response), response.status);
  return response.json();
}

export async function extractFromText(text: string): Promise<ExtractResult> {
  const response = await fetch(`${API_BASE}/ai/extract`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
  if (!response.ok) throw new ApiError(await describe(response), response.status);
  return response.json();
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
  const response = await fetch(`${API_BASE}/ai/extract-file`, {
    method: "POST",
    credentials: "include",
    body: form,
  });
  if (!response.ok) throw new ApiError(await describe(response), response.status);
  return response.json();
}

async function describe(response: Response): Promise<string> {
  try {
    const body = await response.json();
    if (typeof body?.detail === "string") return body.detail;
    if (Array.isArray(body?.detail)) {
      const first = body.detail[0];
      return first?.msg ?? "That request was not valid.";
    }
  } catch {
    // fall through
  }
  return `Something went wrong (${response.status}).`;
}
