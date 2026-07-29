"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { blankInvoice, blankLineItem } from "./invoice/defaults";
import { invoiceSchema, type Invoice, type LineItem } from "./invoice/types";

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

  return {
    invoice,
    saveState,
    update,
    updateItem,
    addItem,
    removeItem,
    moveItem,
    reset,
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
