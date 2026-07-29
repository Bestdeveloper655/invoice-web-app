"use client";

import { useMemo, useState } from "react";

import { InvoiceEditor } from "@/components/InvoiceEditor";
import { InvoicePreview } from "@/components/InvoicePreview";
import { ApiError, downloadPdf } from "@/lib/api";
import { computeTotals } from "@/lib/invoice/totals";
import type { PageSize } from "@/lib/invoice/types";
import { useInvoice } from "@/lib/useInvoice";

export default function Home() {
  const {
    invoice,
    saveState,
    update,
    updateItem,
    addItem,
    removeItem,
    moveItem,
    reset,
  } = useInvoice();

  const [pageSize, setPageSize] = useState<PageSize>("A4");
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);

  const totals = useMemo(
    () => (invoice ? computeTotals(invoice) : null),
    [invoice],
  );

  async function handleDownload() {
    if (!invoice) return;
    setDownloading(true);
    setError(null);
    try {
      await downloadPdf(invoice, pageSize);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Could not reach the PDF service. Is the API running on port 8000?",
      );
    } finally {
      setDownloading(false);
    }
  }

  // The draft is restored in an effect, so the first paint has nothing yet.
  if (!invoice || !totals) {
    return (
      <main className="flex min-h-screen items-center justify-center text-sm text-slate-400">
        Loading editor…
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1600px] items-center gap-3 px-4 py-3">
          <h1 className="text-base font-semibold tracking-tight text-slate-900">
            Invoice Generator
          </h1>

          <span className="hidden text-xs text-slate-400 sm:inline">
            {saveState === "saving"
              ? "Saving…"
              : saveState === "saved"
                ? "Saved to this browser"
                : ""}
          </span>

          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPreview((v) => !v)}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 lg:hidden"
            >
              {showPreview ? "Edit" : "Preview"}
            </button>

            <select
              value={pageSize}
              onChange={(e) => setPageSize(e.target.value as PageSize)}
              className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-700 focus:border-slate-900 focus:outline-none"
              aria-label="Page size"
            >
              <option value="A4">A4</option>
              <option value="Letter">US Letter</option>
            </select>

            <button
              type="button"
              onClick={reset}
              className="hidden rounded-md px-2 py-1.5 text-sm text-slate-500 hover:text-slate-900 sm:block"
            >
              Clear
            </button>

            <button
              type="button"
              onClick={handleDownload}
              disabled={downloading}
              className="rounded-md bg-slate-900 px-4 py-1.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {downloading ? "Generating…" : "Download PDF"}
            </button>
          </div>
        </div>

        {error && (
          <div className="border-t border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
            {error}
          </div>
        )}
      </header>

      <main className="mx-auto grid max-w-[1600px] gap-6 px-4 py-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className={showPreview ? "hidden lg:block" : ""}>
          <InvoiceEditor
            invoice={invoice}
            onUpdate={update}
            onUpdateItem={updateItem}
            onAddItem={addItem}
            onRemoveItem={removeItem}
            onMoveItem={moveItem}
          />
        </div>

        <div
          className={[
            showPreview ? "" : "hidden lg:block",
            "lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-auto",
          ].join(" ")}
        >
          <InvoicePreview invoice={invoice} totals={totals} />
        </div>
      </main>
    </div>
  );
}
