"use client";

import { useMemo, useState } from "react";

import { InvoiceDocument } from "@/components/InvoiceDocument";
import { ApiError, downloadPdf } from "@/lib/api";
import { computeTotals } from "@/lib/invoice/totals";
import type { PageSize } from "@/lib/invoice/types";
import { useInvoice } from "@/lib/useInvoice";
import { useTheme } from "@/lib/useTheme";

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

  const { theme, toggle } = useTheme();
  const [preview, setPreview] = useState(false);
  const [pageSize, setPageSize] = useState<PageSize>("A4");
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      <main className="flex min-h-screen items-center justify-center text-sm text-text-muted">
        Loading…
      </main>
    );
  }

  return (
    <div className="min-h-screen">
      <header className="no-print sticky top-0 z-20 border-b border-border bg-surface/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1180px] items-center gap-4 px-5">
          <Brand />

          <span
            className="hidden text-xs text-text-faint transition-opacity sm:inline"
            aria-live="polite"
          >
            {saveState === "saving" ? "Saving…" : saveState === "saved" ? "Saved" : ""}
          </span>

          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={toggle}
              aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              className="btn btn-outline w-[2.125rem] px-0 text-sm"
            >
              {theme === "dark" ? "☀" : "☾"}
            </button>

            <select
              value={pageSize}
              onChange={(e) => setPageSize(e.target.value as PageSize)}
              aria-label="Page size"
              className="h-[2.125rem] rounded-[7px] border border-border-strong bg-surface px-2 text-[13px] text-text focus:border-accent focus:outline-none"
            >
              <option value="A4">A4</option>
              <option value="Letter">Letter</option>
            </select>

            <button type="button" onClick={reset} className="btn btn-ghost hidden sm:inline-flex">
              Clear
            </button>

            <button
              type="button"
              onClick={() => setPreview((v) => !v)}
              aria-pressed={preview}
              className="btn btn-outline"
            >
              {preview ? "Keep editing" : "Preview"}
            </button>

            <button
              type="button"
              onClick={handleDownload}
              disabled={downloading}
              className="btn btn-primary"
            >
              {downloading ? "Generating…" : "Download PDF"}
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="border-t px-5 py-2 text-[13px]"
            style={{
              background: "var(--danger-soft)",
              borderColor: "var(--danger)",
              color: "var(--danger)",
            }}
          >
            {error}
          </div>
        )}
      </header>

      <main className="px-4 pb-20 pt-7 sm:pt-10">
        <div
          className="mx-auto w-full max-w-[860px] rounded-xl"
          style={{ boxShadow: "var(--shadow-sheet)" }}
        >
          <InvoiceDocument
            invoice={invoice}
            totals={totals}
            editable={!preview}
            onUpdate={update}
            onUpdateItem={updateItem}
            onAddItem={addItem}
            onRemoveItem={removeItem}
            onMoveItem={moveItem}
          />
        </div>

        <p className="no-print mx-auto mt-5 max-w-[860px] text-center text-xs text-text-faint">
          {preview
            ? "This is exactly how your PDF will look."
            : "Click any field on the invoice to edit it. Nothing is sent anywhere until you download."}
        </p>
      </main>
    </div>
  );
}

function Brand() {
  return (
    <a href="/" className="flex items-center gap-2.5">
      <span
        className="flex h-7 w-7 items-center justify-center rounded-[7px] text-[13px] font-bold"
        style={{ background: "var(--accent)", color: "var(--accent-text)" }}
        aria-hidden
      >
        ₨
      </span>
      <span className="text-[15px] font-semibold tracking-[-0.01em]">Invoicely</span>
    </a>
  );
}
