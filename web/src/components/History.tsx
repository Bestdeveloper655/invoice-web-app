"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { Notice } from "@/components/Notice";
import { SignedIn } from "@/components/SignedIn";
import { messageFor } from "@/lib/api";
import {
  chosenStatus,
  KINDS,
  STATUS_LABELS,
  type SettableStatus,
} from "@/lib/invoice/documents";
import { formatAmount } from "@/lib/invoice/money";
import { DOCUMENT_TYPES, type DocumentType } from "@/lib/invoice/types";
import {
  deleteInvoice,
  downloadSaved,
  duplicateInvoice,
  listInvoices,
  setInvoiceStatus,
  type InvoiceList,
  type InvoiceSummary,
} from "@/lib/saved";

const PAGE = 25;

export function History() {
  return (
    <SignedIn prompt="History needs an account. Sign up and your invoices will be saved here.">
      {() => <HistoryList />}
    </SignedIn>
  );
}

function HistoryList() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [type, setType] = useState<DocumentType | "">("");
  const [offset, setOffset] = useState(0);
  const [list, setList] = useState<InvoiceList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  // Typing fires several requests; only the newest may be shown.
  const latest = useRef(0);

  const load = useCallback(async () => {
    const ticket = ++latest.current;
    try {
      const found = await listInvoices({ q, type, limit: PAGE, offset });
      if (ticket === latest.current) setList(found);
    } catch (err) {
      if (ticket === latest.current) setError(messageFor(err));
    }
  }, [q, type, offset]);

  useEffect(() => {
    const timer = setTimeout(load, q ? 250 : 0);
    return () => clearTimeout(timer);
  }, [load, q]);

  async function act(id: string, action: () => Promise<unknown>, reload = true) {
    setBusyId(id);
    setError(null);
    try {
      await action();
      if (reload) await load();
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusyId(null);
    }
  }

  if (!list) {
    return error ? (
      <Notice tone="error" className="mx-auto max-w-[560px] text-center">
        {error}
      </Notice>
    ) : (
      <p className="text-center text-[14px] text-text-muted">Loading…</p>
    );
  }

  if (!list.total && !q && !type) {
    return (
      <div className="panel mx-auto max-w-[560px] p-10 text-center">
        <p className="text-[14px] text-text-muted">
          No saved invoices yet. They appear here once you save or download one.
        </p>
        <Link href="/?new=1" className="btn btn-primary mt-5">
          Create an invoice
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1080px] space-y-4">
      {error && <Notice tone="error">{error}</Notice>}

      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          aria-label="Search by number or client"
          placeholder="Search by number or client"
          className="input min-w-0 sm:max-w-[320px] sm:flex-1"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOffset(0);
          }}
        />
        <select
          aria-label="Show"
          className="input w-auto max-sm:flex-1"
          value={type}
          onChange={(e) => {
            setType(e.target.value as DocumentType | "");
            setOffset(0);
          }}
        >
          <option value="">All documents</option>
          {DOCUMENT_TYPES.map((t) => (
            <option key={t} value={t}>
              {KINDS[t].plural}
            </option>
          ))}
        </select>
        <Link href="/?new=1" className="btn btn-primary sm:ml-auto">
          New invoice
        </Link>
      </div>

      {list.items.length === 0 ? (
        <p className="panel p-8 text-center text-[14px] text-text-muted">
          {q ? `Nothing matches “${q}”.` : "Nothing of this kind yet."}
        </p>
      ) : (
        <div className="panel">
          <div
            aria-hidden
            className={`hidden border-b border-border px-4 py-2.5 text-[12.5px] font-medium text-text-faint ${COLUMNS}`}
          >
            <span>Number</span>
            <span>Client</span>
            <span>Date</span>
            <span>Status</span>
            <span className="text-right">Amount</span>
            <span />
          </div>
          <ul className="divide-y divide-border">
            {list.items.map((item) => (
              <Row
                key={item.id}
                item={item}
                busy={busyId === item.id}
                onStatus={(status) => act(item.id, () => setInvoiceStatus(item.id, status))}
                onDownload={() =>
                  act(item.id, () => downloadSaved(item.id, item.number), false)
                }
                onDuplicate={() =>
                  act(
                    item.id,
                    async () => router.push(`/?invoice=${(await duplicateInvoice(item.id)).id}`),
                    false,
                  )
                }
                onDelete={() => {
                  if (
                    window.confirm(
                      `Delete ${KINDS[item.type].label.toLowerCase()} ${item.number}? This can't be undone. If it repeats, that stops too.`,
                    )
                  ) {
                    void act(item.id, () => deleteInvoice(item.id));
                  }
                }}
              />
            ))}
          </ul>
        </div>
      )}

      {list.total > PAGE && (
        <div className="flex items-center justify-center gap-4 text-[13px] text-text-muted">
          <button
            type="button"
            className="btn btn-ghost disabled:opacity-50"
            disabled={offset === 0}
            onClick={() => setOffset(Math.max(0, offset - PAGE))}
          >
            Newer
          </button>
          {offset + 1}–{Math.min(offset + PAGE, list.total)} of {list.total}
          <button
            type="button"
            className="btn btn-ghost disabled:opacity-50"
            disabled={offset + PAGE >= list.total}
            onClick={() => setOffset(offset + PAGE)}
          >
            Older
          </button>
        </div>
      )}

      {list.hidden > 0 && (
        <p className="text-center text-[13px] text-text-muted">
          {list.hidden} older {list.hidden === 1 ? "invoice is" : "invoices are"} stored
          safely. Free accounts can open their latest 3.{" "}
          <Link href="/pricing" className="underline underline-offset-2">
            Pro opens them all
          </Link>
          .
        </p>
      )}
    </div>
  );
}

/** Shared by the headings and the rows so they line up. */
const COLUMNS =
  "md:grid md:grid-cols-[9rem_minmax(0,1fr)_6.5rem_7.5rem_8rem_12.5rem] md:items-center md:gap-4";

function Row({
  item,
  busy,
  onStatus,
  onDownload,
  onDuplicate,
  onDelete,
}: {
  item: InvoiceSummary;
  busy: boolean;
  onStatus: (status: SettableStatus) => void;
  onDownload: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  return (
    <li
      className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-3 text-[13.5px] ${COLUMNS}`}
    >
      <span className="min-w-0">
        <Link
          href={`/?invoice=${item.id}`}
          className="block truncate font-semibold text-accent hover:underline"
        >
          {item.number}
        </Link>
        {item.type !== "invoice" && (
          <span className="block text-[12px] text-text-faint">{KINDS[item.type].label}</span>
        )}
      </span>
      <span className="order-3 truncate text-text-muted md:order-none">
        {item.client_name || "No client name"}
      </span>
      <span className="order-4 text-right tabular-nums text-text-muted md:order-none md:text-left">
        {item.issue_date}
      </span>

      <span className="order-5 md:order-none">
        <select
          aria-label={`Status of ${item.number}`}
          disabled={busy}
          value={chosenStatus(item.status)}
          onChange={(e) => onStatus(e.target.value as SettableStatus)}
          className="input h-[2rem] w-auto text-[12.5px]"
        >
          {KINDS[item.type].statuses.map((status) => (
            <option key={status} value={status}>
              {/* A sent one past its date shows that instead. */}
              {STATUS_LABELS[status === chosenStatus(item.status) ? item.status : status]}
            </option>
          ))}
        </select>
      </span>

      <span className="text-right font-semibold tabular-nums max-md:order-2">
        {item.currency} {formatAmount(item.total_minor, item.currency)}
      </span>

      <span className="order-6 flex justify-end md:order-none">
        <button type="button" disabled={busy} onClick={onDownload} className="row-btn">
          PDF
        </button>
        <button type="button" disabled={busy} onClick={onDuplicate} className="row-btn">
          Duplicate
        </button>
        <button type="button" disabled={busy} onClick={onDelete} className="row-btn">
          Delete
        </button>
      </span>
    </li>
  );
}
