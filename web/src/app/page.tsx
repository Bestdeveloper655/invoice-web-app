"use client";

import { useMemo, useRef, useState } from "react";

import { Hero } from "@/components/Hero";
import { InvoiceDocument } from "@/components/InvoiceDocument";
import { InvoiceForm } from "@/components/InvoiceForm";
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
        {/* Dissolves the aurora into the page colour before the band ends, so
            there is no edge where the two meet. */}
        <div aria-hidden className="band-bottom-fade" />
      </div>

      <section id="invoice" ref={sheetRef} className="scroll-mt-4">
        {error && (
          <div
            role="alert"
            className="border-b px-5 py-2.5 text-center text-[13px]"
            style={{
              background: "var(--danger-soft)",
              borderColor: "var(--danger)",
              color: "var(--danger)",
            }}
          >
            {error}
          </div>
        )}

        <div className="px-4 pb-24 pt-10">
          {!invoice || !totals ? (
            <p className="py-20 text-center text-sm text-text-muted">Loading…</p>
          ) : (
            <div className="mx-auto max-w-[1500px] space-y-5">
              <SheetControls
                pageSize={pageSize}
                onPageSize={setPageSize}
                onClear={reset}
                onPreview={() => setPreview((v) => !v)}
                onDownload={handleDownload}
                preview={preview}
                downloading={downloading}
                disabled={!invoice}
                saveState={saveState}
              />

              {/* Two panels above `xl`: form left, live preview right. Below
                  that there is not enough width for both, so the Preview
                  button swaps between them instead. */}
              <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,760px)] xl:items-start">
                <div className={preview ? "hidden xl:block" : ""}>
                  <InvoiceForm
                    invoice={invoice}
                    totals={totals}
                    onUpdate={update}
                    onUpdateItem={updateItem}
                    onAddItem={addItem}
                    onRemoveItem={removeItem}
                    onMoveItem={moveItem}
                  />
                </div>

                <div
                  className={[
                    preview ? "" : "hidden xl:block",
                    "xl:sticky xl:top-6",
                  ].join(" ")}
                >
                  <div className="rounded-xl" style={{ boxShadow: "var(--shadow-sheet)" }}>
                    <InvoiceDocument invoice={invoice} totals={totals} />
                  </div>
                  <p className="no-print mt-3 text-center text-xs text-text-faint">
                    This is exactly how your PDF will look.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* No top border: a hard rule would reinstate exactly the seam the fade
          exists to remove. The padding keeps the footer's light-on-dark text
          clear of the fade, which resolves to near-white in the light theme. */}
      <footer
        className="neon pb-12 pt-44"
        style={{ ["--fade-height" as string]: "150px" }}
      >
        <div aria-hidden className="band-top-fade" />
        <div className="relative z-10 mx-auto flex max-w-[1180px] flex-wrap items-center gap-x-7 gap-y-3 px-5 text-[12.5px]">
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
