import { download, request } from "./api";
import type { Style } from "./invoice/style";
import {
  toWireInvoice,
  type Invoice,
  type LineItem,
  type PageSize,
  type Party,
  type Totals,
} from "./invoice/types";

export type InvoiceStatus = "draft" | "sent" | "paid" | "overdue";

/** An invoice as the API returns it: lines carry no client-side id. */
export type WireInvoice = Omit<Invoice, "items"> & {
  items: Array<Omit<LineItem, "id">>;
};

export type SavedInvoice = {
  id: string;
  status: InvoiceStatus;
  client_id: string | null;
  page_size: PageSize;
  style: Style;
  share_token: string;
  invoice: WireInvoice;
};

export type InvoiceSummary = {
  id: string;
  number: string;
  client_name: string;
  currency: string;
  total_minor: number;
  issue_date: string | null;
  due_date: string | null;
  status: InvoiceStatus;
  share_token: string;
};

export type InvoiceList = { items: InvoiceSummary[]; total: number; hidden: number };

export type SaveBody = {
  invoice: Invoice;
  pageSize: PageSize;
  style: Style;
  clientId: string | null;
};

const wire = (body: SaveBody) => ({
  invoice: toWireInvoice(body.invoice),
  page_size: body.pageSize,
  style: body.style,
  client_id: body.clientId,
});

/** Create, or update when there is an id. */
export function saveInvoice(body: SaveBody, id?: string): Promise<SavedInvoice> {
  return id
    ? request(`/invoices/${id}`, "PUT", wire(body))
    : request("/invoices", "POST", wire(body));
}

export function listInvoices(params: {
  q: string;
  limit: number;
  offset: number;
}): Promise<InvoiceList> {
  const query = new URLSearchParams({
    q: params.q,
    limit: String(params.limit),
    offset: String(params.offset),
  });
  return request(`/invoices?${query}`);
}

export const fetchInvoice = (id: string): Promise<SavedInvoice> =>
  request(`/invoices/${id}`);

export const fetchNextNumber = (): Promise<{ number: string }> =>
  request("/invoices/next-number");

export const duplicateInvoice = (id: string): Promise<SavedInvoice> =>
  request(`/invoices/${id}/duplicate`, "POST");

export const deleteInvoice = (id: string): Promise<void> =>
  request(`/invoices/${id}`, "DELETE");

export const setInvoiceStatus = (
  id: string,
  status: Exclude<InvoiceStatus, "overdue">,
): Promise<SavedInvoice> => request(`/invoices/${id}/status`, "PATCH", { status });

export const emailInvoice = (id: string, to: string): Promise<{ remaining: number }> =>
  request(`/invoices/${id}/email`, "POST", { to });

export const downloadSaved = (id: string, number: string): Promise<void> =>
  download(`/invoices/${id}/pdf`, `${number}.pdf`);

/**
 * Render whatever is in the editor, saved or not.
 *
 * Rendering is server-side on purpose: it's the only way to get output that
 * matches across browsers, and it keeps the PDF free of anything the page
 * happens to be displaying (ads included).
 */
export function downloadDraft(body: SaveBody): Promise<void> {
  const { invoice, page_size, style } = wire(body);
  return download("/render", `${body.invoice.number || "invoice"}.pdf`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ invoice, page_size, style }),
  });
}

/** Where a customer opens a shared invoice. */
export const shareUrl = (token: string): string =>
  `${window.location.origin}/i/${token}`;

export type SharedInvoice = {
  invoice: WireInvoice;
  totals: Totals;
  style: Style;
  page_size: PageSize;
  status: InvoiceStatus;
  branded: boolean;
};

export type Client = Party & { id: string };

export const listClients = (): Promise<Client[]> => request("/clients");

export const saveClient = (party: Party, id?: string): Promise<Client> =>
  id ? request(`/clients/${id}`, "PUT", party) : request("/clients", "POST", party);

export const deleteClient = (id: string): Promise<void> =>
  request(`/clients/${id}`, "DELETE");
