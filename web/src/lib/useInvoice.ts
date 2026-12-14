"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { z } from "zod";

import type { User } from "./auth";
import {
  addDays,
  blankInvoice,
  blankLineItem,
  localDate,
  newId,
  withCurrency,
} from "./invoice/defaults";
import { KINDS } from "./invoice/documents";
import { DEFAULT_STYLE, styleSchema } from "./invoice/style";
import {
  invoiceSchema,
  type DocumentType,
  type Invoice,
  type LineItem,
  type Party,
} from "./invoice/types";
import { fetchNextNumber, saveInvoice, type SavedInvoice, type WireInvoice } from "./saved";

const STORAGE_KEY = "invoice:draft:v2";
/** Held the invoice alone, before accounts could save. */
const OLD_STORAGE_KEY = "invoice:draft:v1";
const SAVE_DEBOUNCE_MS = 400;

const STATUSES = [
  "draft",
  "sent",
  "paid",
  "accepted",
  "declined",
  "overdue",
  "expired",
] as const;

const docSchema = z.object({
  invoice: invoiceSchema,
  style: styleSchema,
  pageSize: z.enum(["A4", "Letter"]),
  clientId: z.string().nullable(),
  /** The number was filled in for them, so it may be changed for them too. */
  autoNumber: z.boolean().default(false),
  /** Where it lives on the account, or null if it was never saved to one. */
  saved: z
    .object({
      id: z.string(),
      ownerId: z.string(),
      status: z.enum(STATUSES),
      shareToken: z.string(),
    })
    .nullable(),
  /** Edited since it was started, opened or last saved. */
  dirty: z.boolean(),
});
export type Doc = z.infer<typeof docSchema>;

export type LocalState = "idle" | "saving" | "saved";

const EMPTY_PARTY: Party = {
  name: "",
  address: "",
  email: "",
  phone: "",
  tax_number: "",
};

const blankDoc = (): Doc => ({
  invoice: blankInvoice(),
  style: DEFAULT_STYLE,
  pageSize: "A4",
  clientId: null,
  autoNumber: true,
  saved: null,
  dirty: false,
});

/**
 * The invoice being edited.
 *
 * Every change goes to localStorage, so a refresh never loses work, signed in
 * or not. Saving to the account is separate and explicit: `saved` says where
 * it went, and `dirty` whether it has moved on since.
 */
export function useInvoice(user: User | null, authLoading: boolean) {
  const [doc, setDoc] = useState<Doc | null>(null);
  /** Counts blank documents started, so each asks for a number of its own. */
  const [started, setStarted] = useState(0);
  /** The last version written to this browser, and whether that worked. */
  const [stored, setStored] = useState<{ doc: Doc; ok: boolean } | null>(null);
  /** An edit that hasn't been written to this browser yet. */
  const pending = useRef<Doc | null>(null);
  const localState: LocalState =
    doc && stored?.doc !== doc ? "saving" : stored?.ok ? "saved" : "idle";

  // Wait for auth: what may be restored depends on who is signed in. Keyed on
  // the id, so refreshing the user object doesn't run it again.
  const userId = user?.id ?? null;
  const userRef = useRef(user);
  useEffect(() => {
    userRef.current = user;
  });
  useEffect(() => {
    if (authLoading) return;
    setDoc((current) => forUser(current ?? restore() ?? blankDoc(), userRef.current));
  }, [authLoading, userId]);

  // A fresh draft on an account takes the next free number of its type.
  const numberFor =
    userId !== null && doc?.autoNumber && !doc.saved ? doc.invoice.type : null;
  useEffect(() => {
    if (!numberFor) return;
    let cancelled = false;
    fetchNextNumber(numberFor)
      .then(({ number }) => {
        if (cancelled) return;
        setDoc((d) =>
          d?.autoNumber && !d.saved && d.invoice.type === numberFor
            ? { ...d, invoice: { ...d.invoice, number } }
            : d,
        );
      })
      .catch(() => {
        // The default stays. Saving reports a clash if there is one.
      });
    return () => {
      cancelled = true;
    };
  }, [numberFor, userId, started]);

  useEffect(() => {
    if (!doc) return;
    pending.current = doc;
    const timer = setTimeout(() => {
      pending.current = null;
      setStored({ doc, ok: store(doc) });
    }, SAVE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [doc]);

  // Leaving before that timer fires, by a link or a refresh, must not cost the
  // last thing typed. Only an edit still waiting is written: writing every time
  // would put back an old draft over a newer one from another tab.
  useEffect(() => {
    const flush = () => {
      if (pending.current) store(pending.current);
      pending.current = null;
    };
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, []);

  const patch = useCallback((change: (doc: Doc) => Partial<Doc>) => {
    setDoc((d) => (d ? { ...d, ...change(d), dirty: true } : d));
  }, []);

  const edit = useCallback(
    (change: (invoice: Invoice) => Invoice) =>
      patch((d) => ({ invoice: change(d.invoice) })),
    [patch],
  );

  const update = useCallback(
    (fields: Partial<Invoice>) =>
      patch((d) => ({
        invoice: { ...d.invoice, ...fields },
        autoNumber: d.autoNumber && fields.number === undefined,
      })),
    [patch],
  );

  /** Turn an unsaved draft into another kind of document. */
  const setType = useCallback(
    (type: DocumentType) =>
      patch((d) => ({
        invoice: {
          ...d.invoice,
          type,
          number: d.autoNumber ? KINDS[type].firstNumber : d.invoice.number,
        },
      })),
    [patch],
  );

  const setCurrency = useCallback(
    (currency: string) => edit((inv) => withCurrency(inv, currency)),
    [edit],
  );

  const updateItem = useCallback(
    (id: string, fields: Partial<LineItem>) =>
      edit((inv) => ({
        ...inv,
        items: inv.items.map((i) => (i.id === id ? { ...i, ...fields } : i)),
      })),
    [edit],
  );

  const addItem = useCallback(
    () => edit((inv) => ({ ...inv, items: [...inv.items, blankLineItem()] })),
    [edit],
  );

  const removeItem = useCallback(
    (id: string) =>
      edit((inv) => {
        const items = inv.items.filter((i) => i.id !== id);
        // Never leave the table empty — an invoice with no rows can't be edited
        // back into existence without a visible row to type into.
        return { ...inv, items: items.length ? items : [blankLineItem()] };
      }),
    [edit],
  );

  const moveItem = useCallback(
    (id: string, direction: -1 | 1) =>
      edit((inv) => {
        const index = inv.items.findIndex((i) => i.id === id);
        const target = index + direction;
        if (index < 0 || target < 0 || target >= inv.items.length) return inv;
        const items = [...inv.items];
        [items[index], items[target]] = [items[target], items[index]];
        return { ...inv, items };
      }),
    [edit],
  );

  const applyExtracted = useCallback(
    (draft: WireInvoice, daysToPay: number | null) =>
      patch((d) => ({
        invoice: mergeExtracted(d.invoice, draft, daysToPay),
        autoNumber: d.autoNumber && !draft.number,
      })),
    [patch],
  );

  /** Start again from a blank invoice with the account's details filled in. */
  const reset = useCallback(() => {
    setDoc(forUser(blankDoc(), userRef.current));
    setStarted((n) => n + 1);
  }, []);

  /** Show an invoice from the account. */
  const open = useCallback((saved: SavedInvoice) => {
    const owner = userRef.current;
    if (!owner) return;
    setDoc({
      invoice: fromWire(saved.invoice),
      style: saved.style,
      pageSize: saved.page_size,
      clientId: saved.client_id,
      autoNumber: false,
      saved: place(saved, owner.id),
      dirty: false,
    });
  }, []);

  /** Take on a new status without touching edits in progress. */
  const setStatus = useCallback((status: Doc["saved"] & object) => {
    setDoc((d) => (d?.saved ? { ...d, saved: status } : d));
  }, []);

  /**
   * Save to the account and return where it went.
   *
   * Anything typed while the request was in flight is kept and still counts as
   * unsaved, which is why the document is compared rather than replaced.
   */
  const save = useCallback(async (): Promise<NonNullable<Doc["saved"]>> => {
    const owner = userRef.current;
    if (!doc || !owner) throw new Error("Nothing to save");
    const saved = await saveInvoice(doc, doc.saved?.id);
    const where = place(saved, owner.id);
    setDoc((d) =>
      d
        ? {
            ...d,
            saved: where,
            autoNumber: false,
            dirty: d.invoice !== doc.invoice,
            // The server fills in a number that was left blank.
            invoice: d.invoice.number.trim()
              ? d.invoice
              : { ...d.invoice, number: saved.invoice.number },
          }
        : d,
    );
    return where;
  }, [doc]);

  /** It is gone from the account, so the next save makes a new copy. */
  const detach = useCallback(() => {
    setDoc((d) => (d ? { ...d, saved: null, dirty: true } : d));
  }, []);

  return {
    doc,
    localState,
    patch,
    update,
    setType,
    setCurrency,
    updateItem,
    addItem,
    removeItem,
    moveItem,
    applyExtracted,
    reset,
    open,
    setStatus,
    save,
    detach,
  };
}

const place = (saved: SavedInvoice, ownerId: string) => ({
  id: saved.id,
  ownerId,
  status: saved.status,
  shareToken: saved.share_token,
});

const fromWire = (invoice: WireInvoice): Invoice => ({
  ...invoice,
  items: invoice.items.length
    ? invoice.items.map((item) => ({ ...item, id: newId() }))
    : [blankLineItem()],
});

/**
 * Fit a document to whoever is signed in.
 *
 * A shared computer is the case to get right: one person's invoice must not be
 * on screen for the next. Edits survive being signed out, since a session can
 * expire mid-way, but never a change to a different account.
 */
function forUser(doc: Doc, user: User | null): Doc {
  if (doc.saved && doc.saved.ownerId !== user?.id) {
    doc = !user && doc.dirty ? { ...doc, saved: null, clientId: null } : blankDoc();
  }
  if (!user || doc.saved) return doc;

  const { invoice } = doc;
  const senderBlank = Object.values(invoice.sender).every((v) => !v);
  return {
    ...doc,
    invoice: {
      ...invoice,
      sender: senderBlank ? { ...EMPTY_PARTY, ...user.sender } : invoice.sender,
      logo_data_uri: invoice.logo_data_uri ?? user.logo_data_uri,
    },
  };
}

/** Whether there is anything in it worth keeping. */
export function hasContent(invoice: Invoice): boolean {
  return Boolean(
    invoice.client.name || invoice.items.some((i) => i.description || i.rate_minor),
  );
}

/**
 * Merge an AI-extracted draft over the current invoice.
 *
 * A merge rather than a replace, because the two sides know different things.
 * A photographed receipt rarely shows the user's own business details, and it
 * never carries their logo — replacing wholesale would silently delete what
 * they had already filled in. So an extracted value wins only where it is
 * actually present.
 *
 * Line items are the exception: they are the substance of the extraction, so
 * any found replace the list outright. Merging them positionally would
 * interleave two unrelated sets of work.
 */
function mergeExtracted(
  current: Invoice,
  draft: WireInvoice,
  daysToPay: number | null,
): Invoice {
  const base = withCurrency(current, draft.currency || current.currency);
  const items = draft.items.filter((i) => i.description || i.rate_minor);
  const issued = draft.issue_date ?? base.issue_date ?? localDate();
  // Without this, "due in 30 days" would sit beside the form's own default date.
  const due =
    draft.due_date ??
    (daysToPay === null ? base.due_date : addDays(issued, daysToPay));
  return {
    ...base,
    number: draft.number || base.number,
    issue_date: draft.issue_date ?? (daysToPay === null ? base.issue_date : issued),
    due_date: due,
    payment_terms: draft.payment_terms || base.payment_terms,
    sender: mergeParty(base.sender, draft.sender),
    client: mergeParty(base.client, draft.client),
    items: items.length ? items.map((i) => ({ ...i, id: newId() })) : base.items,
    tax: draft.tax.type === "none" ? base.tax : draft.tax,
    discount: draft.discount.type === "none" ? base.discount : draft.discount,
    shipping_minor: draft.shipping_minor || base.shipping_minor,
    amount_paid_minor: draft.amount_paid_minor || base.amount_paid_minor,
    notes: draft.notes || base.notes,
    terms: draft.terms || base.terms,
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

/** Set once the draft has been cleared, so that leaving the page straight
 *  afterwards doesn't write it back. The page load that follows resets it. */
let cleared = false;

function store(doc: Doc): boolean {
  if (cleared) return false;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(doc));
    localStorage.removeItem(OLD_STORAGE_KEY);
    return true;
  } catch {
    // Private mode or a full quota — the editor still works in memory.
    return false;
  }
}

/**
 * Forget the local draft, for signing out and the like.
 *
 * Nothing more is stored until the page is loaded again, so follow this with a
 * full page load.
 */
export function clearLocalDraft(): void {
  cleared = true;
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(OLD_STORAGE_KEY);
  } catch {
    // Nothing was stored if storage is unavailable.
  }
}

/**
 * Validated rather than trusted: a draft written by an older build may not
 * match the current shape, and a half-parsed invoice is worse than a new one.
 */
function restore(): Doc | null {
  const read = (key: string): unknown => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? "null");
    } catch {
      return null;
    }
  };
  const doc = docSchema.safeParse(read(STORAGE_KEY));
  if (doc.success) return doc.data;
  const old = invoiceSchema.safeParse(read(OLD_STORAGE_KEY));
  return old.success
    ? { ...blankDoc(), invoice: old.data, dirty: hasContent(old.data) }
    : null;
}
