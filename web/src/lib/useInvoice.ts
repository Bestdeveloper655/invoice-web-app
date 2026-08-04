"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { blankInvoice, blankLineItem } from "./invoice/defaults";
import {
  invoiceSchema,
  type Invoice,
  type LineItem,
  type Party,
} from "./invoice/types";

/** The shape /ai/extract returns: an invoice whose items carry no client id. */
type ExtractedInvoice = Omit<Invoice, "items"> & {
  items: Array<Omit<LineItem, "id">>;
};

const STORAGE_KEY = "invoice:draft:v1";
const SAVE_DEBOUNCE_MS = 400;

export type SaveState = "idle" | "saving" | "saved";

/**
 * Invoice state with autosave to localStorage.
 *
 * A guest has no account, so the browser is the only place their work lives.
 * Losing a half-finished invoice to an accidental refresh would undo the whole
 * "no signup required" premise, which is why this exists in the fast slice
 * rather than being deferred.
 */
export function useInvoice() {
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Restore on mount. Deliberately not during render: the server has no
  // localStorage, and reading it while rendering causes a hydration mismatch.
  useEffect(() => {
    setInvoice(restore() ?? blankInvoice());
  }, []);

  useEffect(() => {
    if (!invoice) return;
    setSaveState("saving");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(invoice));
        setSaveState("saved");
      } catch {
        // Private mode or a full quota — the editor still works in memory.
        setSaveState("idle");
      }
    }, SAVE_DEBOUNCE_MS);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [invoice]);

  const update = useCallback((patch: Partial<Invoice>) => {
    setInvoice((current) => (current ? { ...current, ...patch } : current));
  }, []);

  const updateItem = useCallback((id: string, patch: Partial<LineItem>) => {
    setInvoice((current) =>
      current
        ? {
            ...current,
            items: current.items.map((item) =>
              item.id === id ? { ...item, ...patch } : item,
            ),
          }
        : current,
    );
  }, []);

  const addItem = useCallback(() => {
    setInvoice((current) =>
      current ? { ...current, items: [...current.items, blankLineItem()] } : current,
    );
  }, []);

  const removeItem = useCallback((id: string) => {
    setInvoice((current) => {
      if (!current) return current;
      const items = current.items.filter((item) => item.id !== id);
      // Never leave the table empty — an invoice with no rows can't be edited
      // back into existence without a visible row to type into.
      return { ...current, items: items.length ? items : [blankLineItem()] };
    });
  }, []);

  const moveItem = useCallback((id: string, direction: -1 | 1) => {
    setInvoice((current) => {
      if (!current) return current;
      const index = current.items.findIndex((item) => item.id === id);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= current.items.length) return current;
      const items = [...current.items];
      [items[index], items[target]] = [items[target], items[index]];
      return { ...current, items };
    });
  }, []);

  const reset = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    setInvoice(blankInvoice());
  }, []);

  /**
   * Merge an AI-extracted draft over the current invoice.
   *
   * A merge rather than a replace, because the two sides know different
   * things. A photographed receipt rarely shows the user's own business
   * details, and it never carries their logo — replacing wholesale would
   * silently delete what they had already filled in, which is a worse outcome
   * than a field the extraction left blank. So an extracted value wins only
   * where it is actually present.
   *
   * Line items are the exception: they are the substance of the extraction,
   * so any items found replace the list outright. Merging them positionally
   * would interleave two unrelated sets of work.
   */
  const applyExtracted = useCallback((draft: ExtractedInvoice) => {
    setInvoice((current) => {
      const base = current ?? blankInvoice();
      const items = draft.items
        .filter((item) => item.description || item.rate_minor)
        .map((item) => ({
          ...blankLineItem(),
          description: item.description,
          quantity: item.quantity,
          rate_minor: item.rate_minor,
        }));

      return {
        ...base,
        number: draft.number || base.number,
        currency: draft.currency || base.currency,
        issue_date: draft.issue_date ?? base.issue_date,
        due_date: draft.due_date ?? base.due_date,
        payment_terms: draft.payment_terms || base.payment_terms,
        sender: mergeParty(base.sender, draft.sender),
        client: mergeParty(base.client, draft.client),
        items: items.length ? items : base.items,
        tax: draft.tax.type === "none" ? base.tax : draft.tax,
        discount: draft.discount.type === "none" ? base.discount : draft.discount,
        shipping_minor: draft.shipping_minor || base.shipping_minor,
        amount_paid_minor: draft.amount_paid_minor || base.amount_paid_minor,
        notes: draft.notes || base.notes,
        terms: draft.terms || base.terms,
        // Never carried by an extraction — the logo is the user's, not the
        // document's.
        logo_data_uri: base.logo_data_uri,
      };
    });
  }, []);

  return {
    invoice,
    saveState,
    update,
    updateItem,
    addItem,
    removeItem,
    moveItem,
    reset,
    applyExtracted,
  };
}

/** Field-by-field, so a blank extracted email doesn't erase a real one. */
function mergeParty(base: Party, extracted: Party): Party {
  return {
    name: extracted.name || base.name,
    address: extracted.address || base.address,
    email: extracted.email || base.email,
    phone: extracted.phone || base.phone,
    tax_number: extracted.tax_number || base.tax_number,
  };
}

function restore(): Invoice | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    // Validate rather than trust: a draft saved by an older build of the app
    // may not match the current schema, and a half-parsed invoice is worse
    // than a fresh one.
    const parsed = invoiceSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
