"use client";

import { useMemo, useRef, useState } from "react";

import { Hero } from "@/components/Hero";
import { InvoiceDocument } from "@/components/InvoiceDocument";
import { Logo, SiteHeader } from "@/components/SiteHeader";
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
  const sheetRef = useRef<HTMLDivElement>(null);

  const totals = useMemo(
    () => (invoice ? computeTotals(invoice) : null),
    [invoice],
  );

  function scrollToSheet() {
    sheetRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /** Preview from the hero: switch mode, then bring the sheet into view. */
  function previewFromHero() {
    setPreview(true);
    scrollToSheet();
  }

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

  return (
    <div className="min-h-screen">
      {/* The neon band is fixed dark in both themes — the aurora only reads on
          a dark base. The page below follows the theme toggle. */}
      <div className="neon neon-drift">
        <SiteHeader />
        <Hero
          onPreview={previewFromHero}
          onDownload={handleDownload}
          downloading={downloading}
          disabled={!invoice}
        />
      </div>

      <section id="invoice" ref={sheetRef} className="scroll-mt-4">
        {/* Toolbar. Sticky so Download stays reachable however far you scroll. */}
        <div className="no-print sticky top-0 z-20 border-b border-border bg-surface/92 backdrop-blur-md">
          {/* Wraps rather than fixes its height: at ~400px the control row is
              wider than the viewport, and a fixed-height flex row would push
              Download off-screen instead of onto a second line. */}
          <div className="mx-auto flex min-h-14 max-w-[1180px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 sm:px-5">
            <div className="hidden items-center gap-3 sm:flex">
              <span className="text-[13px] font-medium text-text">Your invoice</span>
              <span className="text-xs text-text-faint" aria-live="polite">
                {saveState === "saving"
                  ? "Saving…"
                  : saveState === "saved"
                    ? "Saved"
                    : ""}
              </span>
            </div>

            <div className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto sm:flex-nowrap">
              <button
                type="button"
                onClick={toggle}
                aria-label={
                  theme === "dark" ? "Switch to light theme" : "Switch to dark theme"
                }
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

              <button
                type="button"
                onClick={reset}
                className="btn btn-ghost hidden sm:inline-flex"
              >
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
                disabled={downloading || !invoice}
                /* Full width on its own row below sm — the control row is too
                   narrow to fit it inline on a phone. */
                className="btn neon-cta w-full rounded-full font-semibold sm:w-auto"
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
        </div>

        <div className="px-4 pb-24 pt-8">
          {!invoice || !totals ? (
            <p className="py-20 text-center text-sm text-text-muted">Loading…</p>
          ) : (
            <>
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
                  : "Click any field on the invoice to edit it."}
              </p>
            </>
          )}
        </div>
      </section>

      <footer className="neon border-t border-white/10 py-10">
        <div className="mx-auto flex max-w-[1180px] flex-wrap items-center gap-x-7 gap-y-3 px-5 text-[12.5px]">
          <Logo compact />
          <span className="text-[color:var(--neon-ink-faint)]">
            © {new Date().getFullYear()} AI Invoice Generator
          </span>
          <a href="/help" className="neon-link ml-auto">
            Help
          </a>
          <a href="/history" className="neon-link">
            History
          </a>
        </div>
      </footer>
    </div>
  );
}
