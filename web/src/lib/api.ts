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

/** What to show someone when a call fails, whatever the reason. */
export function messageFor(err: unknown): string {
  return err instanceof ApiError
    ? err.message
    : "Could not reach the server. Check your connection and try again.";
}

/**
 * Call the API, throwing ApiError with a readable message on failure.
 *
 * The session is an httpOnly cookie. Through the /api proxy the browser would
 * send it anyway; `credentials` is explicit because NEXT_PUBLIC_API_BASE can
 * point at another origin, where fetch drops cookies unless asked.
 */
export async function call(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: "include",
  });
  if (!response.ok) {
    throw new ApiError(await describeFailure(response), response.status);
  }
  return response;
}

/** A JSON request and response. A 204 resolves to undefined. */
export async function request<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const response = await call(path, {
    method,
    ...(body === undefined
      ? {}
      : {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
  });
  return response.status === 204 ? (undefined as T) : response.json();
}

/** Fetch a file and hand it to the browser as a download. */
export async function download(
  path: string,
  fallbackName: string,
  init?: RequestInit,
): Promise<void> {
  const response = await call(path, init);
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download =
    response.headers.get("content-disposition")?.match(/filename="([^"]+)"/)?.[1] ??
    fallbackName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoke on the next tick — Safari cancels the download if the URL dies first.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Names for the fields people can actually get wrong. */
const FIELDS: Record<string, string> = {
  quantity: "Quantity",
  rate_minor: "Rate",
  description: "Item description",
  shipping_minor: "Shipping",
  amount_paid_minor: "Amount paid",
  number: "Invoice number",
  payment_terms: "Payment terms",
  po_number: "PO number",
  ship_to: "Ship to",
  logo_data_uri: "Logo",
  payment_url: "Payment link",
  starts_on: "Start date",
  email_to: "Email",
  notes: "Notes",
  terms: "Terms",
  email: "Email",
  to: "Email",
  password: "Password",
  name: "Name",
  address: "Address",
  phone: "Phone",
  tax_number: "Tax number",
  issue_date: "Date",
  due_date: "Due date",
  text: "Description",
};

type ValidationError = {
  loc?: Array<string | number>;
  msg?: string;
  type?: string;
  ctx?: { max_length?: number };
};

async function describeFailure(response: Response): Promise<string> {
  try {
    const { detail } = await response.json();
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail) && detail[0]) return describeValidation(detail[0]);
  } catch {
    // Not JSON: a proxy error page, most likely.
  }
  return response.status >= 500
    ? "The server had a problem. Try again in a moment."
    : `That didn't work (error ${response.status}).`;
}

/** FastAPI reports `invoice.items.0.quantity: Input should be…`. Say it plainly. */
function describeValidation(error: ValidationError): string {
  // Our own messages, raised as ValueError, are already written for people.
  if (error.type === "value_error") {
    return (error.msg ?? "").replace(/^Value error, /, "");
  }
  const loc = error.loc ?? [];
  const field = [...loc].reverse().find((part) => typeof part === "string" && part in FIELDS);
  const row = loc[loc.indexOf("items") + 1];
  const where =
    (field ? FIELDS[field] : "One of the fields") +
    (loc.includes("items") && typeof row === "number" ? ` on line ${row + 1}` : "");

  if (error.type === "string_too_long") {
    return `${where} is too long (limit ${error.ctx?.max_length} characters).`;
  }
  if (error.type === "string_too_short" && field === "password") {
    return "Password is too short.";
  }
  if (error.type === "too_long") return "An invoice can have up to 200 lines.";
  return `${where} isn't valid. Check it and try again.`;
}
