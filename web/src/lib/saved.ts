import { download, request } from "./api";
import type { DocumentStatus, SettableStatus } from "./invoice/documents";
import type { Style } from "./invoice/style";
import {
  toWireInvoice,
  type DocumentType,
  type Invoice,
  type LineItem,
  type PageSize,
  type Party,
  type Totals,
} from "./invoice/types";

/** An invoice as the API returns it: lines carry no client-side id. */
export type WireInvoice = Omit<Invoice, "items"> & {
  items: Array<Omit<LineItem, "id">>;
};

export type SavedInvoice = {
  id: string;
  status: DocumentStatus;
  client_id: string | null;
  page_size: PageSize;
  style: Style;
  share_token: string;
  invoice: WireInvoice;
};

export type InvoiceSummary = {
  id: string;
  type: DocumentType;
  number: string;
  client_name: string;
  currency: string;
  total_minor: number;
  issue_date: string | null;
  due_date: string | null;
  status: DocumentStatus;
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
  type: DocumentType | "";
  limit: number;
  offset: number;
}): Promise<InvoiceList> {
  const query = new URLSearchParams({
    q: params.q,
    limit: String(params.limit),
    offset: String(params.offset),
  });
  if (params.type) query.set("type", params.type);
  return request(`/invoices?${query}`);
}

export const fetchInvoice = (id: string): Promise<SavedInvoice> =>
  request(`/invoices/${id}`);

export const fetchNextNumber = (type: DocumentType): Promise<{ number: string }> =>
  request(`/invoices/next-number?type=${type}`);

export const duplicateInvoice = (id: string): Promise<SavedInvoice> =>
  request(`/invoices/${id}/duplicate`, "POST");

/** Make an invoice from a quote, or a credit note from an invoice. */
export const convertInvoice = (id: string, type: DocumentType): Promise<SavedInvoice> =>
  request(`/invoices/${id}/convert`, "POST", { type });

export const deleteInvoice = (id: string): Promise<void> =>
  request(`/invoices/${id}`, "DELETE");

export const setInvoiceStatus = (
  id: string,
  status: SettableStatus,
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
  status: DocumentStatus;
  branded: boolean;
};

export type Client = Party & { id: string };

export const listClients = (): Promise<Client[]> => request("/clients");

export const saveClient = (party: Party, id?: string): Promise<Client> =>
  id ? request(`/clients/${id}`, "PUT", party) : request("/clients", "POST", party);

export const deleteClient = (id: string): Promise<void> =>
  request(`/clients/${id}`, "DELETE");

export const FREQUENCIES = [
  { value: "weekly", label: "Every week" },
  { value: "monthly", label: "Every month" },
  { value: "quarterly", label: "Every 3 months" },
  { value: "yearly", label: "Every year" },
] as const;
export type Frequency = (typeof FREQUENCIES)[number]["value"];

export type ScheduleBody = {
  frequency: Frequency;
  starts_on: string;
  /** Null makes the invoice without sending it. */
  email_to: string | null;
};

export type Schedule = {
  id: string;
  invoice_id: string;
  number: string;
  client_name: string;
  currency: string;
  total_minor: number;
  frequency: Frequency;
  starts_on: string;
  next_run_at: string;
  last_run_at: string | null;
  active: boolean;
  email_to: string;
  last_error: string | null;
};

export const listSchedules = (): Promise<Schedule[]> => request("/recurring");

export const createSchedule = (
  invoiceId: string,
  body: ScheduleBody,
): Promise<Schedule> =>
  request("/recurring", "POST", { ...body, invoice_id: invoiceId });

export const updateSchedule = (id: string, body: ScheduleBody): Promise<Schedule> =>
  request(`/recurring/${id}`, "PUT", body);

export const setScheduleActive = (id: string, active: boolean): Promise<Schedule> =>
  request(`/recurring/${id}`, "PATCH", { active });

export const deleteSchedule = (id: string): Promise<void> =>
  request(`/recurring/${id}`, "DELETE");
