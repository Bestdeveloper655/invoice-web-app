import data from "./labels.json";
import type { DocumentType } from "./types";

/**
 * The kinds of document, and the words printed on them.
 *
 * labels.json is a copy of api/app/templates/labels.json, and a test on the API
 * side fails if they differ.
 */
type Words = (typeof data.languages)["en"];
const LANGUAGE_WORDS = data.languages as Record<string, Words>;

export const LANGUAGES = Object.entries(LANGUAGE_WORDS).map(([code, words]) => ({
  code,
  name: words.name,
}));

/** Mirrors `labels` in api/app/services/documents.py. */
export function labels(language: string, type: DocumentType) {
  const words = LANGUAGE_WORDS[language] ?? LANGUAGE_WORDS.en;
  const dateKey = data.date[type] as keyof Words | null;
  return {
    ...words,
    title: words[type],
    party: words[data.party[type] as keyof Words],
    date: dateKey && words[dateKey],
  };
}

export type DocumentStatus =
  | "draft"
  | "sent"
  | "paid"
  | "accepted"
  | "declined"
  // Worked out from the date rather than chosen.
  | "overdue"
  | "expired";
export type SettableStatus = Exclude<DocumentStatus, "overdue" | "expired">;

export const STATUS_LABELS: Record<DocumentStatus, string> = {
  draft: "Draft",
  sent: "Sent",
  paid: "Paid",
  accepted: "Accepted",
  declined: "Declined",
  overdue: "Overdue",
  expired: "Expired",
};

type Kind = {
  label: string;
  plural: string;
  firstNumber: string;
  statuses: readonly SettableStatus[];
  /** What it can be turned into, and what to call doing so. */
  convert?: { to: DocumentType; label: string };
};

export const KINDS: Record<DocumentType, Kind> = {
  invoice: {
    label: "Invoice",
    plural: "Invoices",
    firstNumber: "INV-0001",
    statuses: ["draft", "sent", "paid"],
    convert: { to: "credit_note", label: "Make credit note" },
  },
  quote: {
    label: "Quote",
    plural: "Quotes",
    firstNumber: "QUO-0001",
    statuses: ["draft", "sent", "accepted", "declined"],
    convert: { to: "invoice", label: "Turn into invoice" },
  },
  credit_note: {
    label: "Credit note",
    plural: "Credit notes",
    firstNumber: "CN-0001",
    statuses: ["draft", "sent"],
  },
  purchase_order: {
    label: "Purchase order",
    plural: "Purchase orders",
    firstNumber: "PO-0001",
    statuses: ["draft", "sent", "accepted", "declined"],
  },
};

/** The option to select for a status that is worked out rather than set. */
export const chosenStatus = (status: DocumentStatus): SettableStatus =>
  status === "overdue" || status === "expired" ? "sent" : status;

/** The host a payment link leads to, or null if it isn't a usable link. */
export function paymentHost(url: string): string | null {
  try {
    const parsed = new URL(url.trim());
    const ok =
      parsed.protocol === "https:" &&
      parsed.hostname.includes(".") &&
      !parsed.username &&
      !parsed.password;
    return ok ? parsed.hostname : null;
  } catch {
    return null;
  }
}
