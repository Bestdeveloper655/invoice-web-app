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
      <main className="flex min-h-screen items-center justify-center text-sm text-app-muted">
        Loading…
      </main>
    );
  }

  return (
    <div className="min-h-screen">
      <header className="no-print sticky top-0 z-20 border-b border-app-border bg-app-panel/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1100px] items-center gap-3 px-4">
          <span className="text-[15px] font-semibold tracking-tight">Invoice</span>

          <span className="hidden text-xs text-app-muted sm:inline">
            {saveState === "saving"
              ? "Saving…"
              : saveState === "saved"
                ? "Saved"
                : ""}
          </span>

          <div className="ml-auto flex items-center gap-2">
            <IconButton
              label={theme === "dark" ? "Switch to light" : "Switch to dark"}
              onClick={toggle}
            >
              {theme === "dark" ? "☀" : "☾"}
            </IconButton>

            <select
              value={pageSize}
              onChange={(e) => setPageSize(e.target.value as PageSize)}
              aria-label="Page size"
              className="h-8 rounded-md border border-app-border bg-app-panel px-2 text-xs text-app-text focus:border-app-accent focus:outline-none"
            >
              <option value="A4">A4</option>
              <option value="Letter">Letter</option>
            </select>

            <button
              type="button"
              onClick={reset}
              className="hidden h-8 rounded-md px-2 text-xs text-app-muted transition hover:text-app-text sm:block"
            >
              Clear
            </button>

            <button
              type="button"
              onClick={() => setPreview((v) => !v)}
              aria-pressed={preview}
              className={[
                "h-8 rounded-md border px-3 text-xs font-medium transition",
                preview
                  ? "border-app-accent bg-app-accent text-app-accent-text"
                  : "border-app-border text-app-text hover:border-app-muted",
              ].join(" ")}
            >
              {preview ? "Edit" : "Preview"}
            </button>

            <button
              type="button"
              onClick={handleDownload}
              disabled={downloading}
              className="h-8 rounded-md bg-app-accent px-3.5 text-xs font-semibold text-app-accent-text transition hover:opacity-90 disabled:opacity-50"
            >
              {downloading ? "Generating…" : "Download PDF"}
            </button>
          </div>
        </div>

        {error && (
          <div className="border-t border-red-300/40 bg-red-500/10 px-4 py-2 text-xs text-red-500">
            {error}
          </div>
        )}
      </header>

      <main className="px-4 py-8 sm:py-12">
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

        <p className="no-print mx-auto mt-5 max-w-[820px] text-center text-xs text-app-muted">
          {preview
            ? "This is exactly how the PDF will look."
            : "Click any field to edit it."}
        </p>
      </main>
    </div>
  );
}

function IconButton({
  children,
  label,
  onClick,
}: {
  children: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="flex h-8 w-8 items-center justify-center rounded-md border border-app-border text-sm text-app-text transition hover:border-app-muted"
    >
      {children}
    </button>
  );
}
