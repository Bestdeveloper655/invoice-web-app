"use client";

import { useMemo, useRef, useState } from "react";

import { Hero } from "@/components/Hero";
import { InvoiceDocument } from "@/components/InvoiceDocument";
import { SheetControls } from "@/components/SheetControls";
import { Logo, SiteHeader } from "@/components/SiteHeader";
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

      {/* band-fade carries the hero's violet down over ~420px so there is no
          hard seam between the band and the page. */}
      <section id="invoice" ref={sheetRef} className="band-fade scroll-mt-4">
        {/* Only the two actions you use repeatedly. Sticky, so Download stays
            reachable however far down the invoice you are. */}
        <div className="no-print sticky top-0 z-20 border-b border-border bg-surface/80 backdrop-blur-md">
          <div className="mx-auto flex min-h-14 max-w-[1180px] items-center gap-3 px-4 py-2 sm:px-5">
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

            <div className="flex w-full items-center gap-2 sm:ml-auto sm:w-auto">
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
                className="btn neon-cta ml-auto rounded-full font-semibold sm:ml-0"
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
            <div className="mx-auto flex max-w-[1120px] flex-col gap-5 lg:flex-row lg:items-start lg:gap-7">
              {/* Controls come first in the DOM on narrow screens so they sit
                  above the sheet, and move to the right of it on wide ones. */}
              <aside className="no-print order-1 w-full lg:order-2 lg:sticky lg:top-[4.75rem] lg:w-[230px] lg:shrink-0">
                <SheetControls
                  pageSize={pageSize}
                  onPageSize={setPageSize}
                  onClear={reset}
                />
              </aside>

              <div className="order-2 min-w-0 flex-1 lg:order-1">
                <div className="rounded-xl" style={{ boxShadow: "var(--shadow-sheet)" }}>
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

                <p className="no-print mt-5 text-center text-xs text-text-faint">
                  {preview
                    ? "This is exactly how your PDF will look."
                    : "Click any field on the invoice to edit it."}
                </p>
              </div>
            </div>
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
