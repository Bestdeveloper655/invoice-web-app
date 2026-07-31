import { toApiPayload, type Invoice, type PageSize, type Totals } from "./invoice/types";

// Same-origin by default: /api is proxied to the API by next.config.ts.
const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? "/api";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * Ask the API to render the PDF and hand the browser the download.
 *
 * Rendering is server-side on purpose: it's the only way to get output that
 * matches across browsers, and it keeps the PDF free of anything the page
 * happens to be displaying (ads included).
 */
export async function downloadPdf(
  invoice: Invoice,
  pageSize: PageSize,
): Promise<void> {
  const response = await fetch(`${API_BASE}/render`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(toApiPayload(invoice, pageSize)),
  });

  if (!response.ok) {
    throw new ApiError(await describeFailure(response), response.status);
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filenameFrom(response) ?? `${invoice.number || "invoice"}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoke on the next tick — Safari cancels the download if the URL dies first.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The server's authoritative totals, used to reconcile the local preview. */
export async function fetchTotals(invoice: Invoice): Promise<Totals> {
  const response = await fetch(`${API_BASE}/totals`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(toApiPayload(invoice, "A4")),
  });
  if (!response.ok) {
    throw new ApiError(await describeFailure(response), response.status);
  }
  return response.json();
}

function filenameFrom(response: Response): string | null {
  const header = response.headers.get("content-disposition");
  const match = header?.match(/filename="([^"]+)"/);
  return match?.[1] ?? null;
}

async function describeFailure(response: Response): Promise<string> {
  try {
    const body = await response.json();
    if (Array.isArray(body?.detail)) {
      // FastAPI validation errors: surface the first field that failed.
      const first = body.detail[0];
      const field = first?.loc?.slice(1).join(".") ?? "request";
      return `${field}: ${first?.msg ?? "invalid"}`;
    }
    if (typeof body?.detail === "string") return body.detail;
  } catch {
    // fall through to the generic message
  }
  return `Request failed (${response.status})`;
}
