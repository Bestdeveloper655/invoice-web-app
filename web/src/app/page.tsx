"use client";

import { useMemo, useRef, useState } from "react";

import { Aurora } from "@/components/Aurora";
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
  const workspaceRef = useRef<HTMLElement>(null);

  const totals = useMemo(
    () => (invoice ? computeTotals(invoice) : null),
    [invoice],
  );

  /** Preview from the hero: switch mode, then bring the sheet into view. */
  function previewFromHero() {
    setPreview(true);
    workspaceRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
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
    <>
      <Aurora />

      <div className="page min-h-screen">
        <SiteHeader />

        <Hero
          onPreview={previewFromHero}
          onDownload={handleDownload}
          downloading={downloading}
          disabled={!invoice}
        />

        <section
          id="invoice"
          ref={workspaceRef}
          className="scroll-mt-4 px-4 pb-24 sm:px-6"
        >
          {error && (
            <div
              role="alert"
              className="mx-auto mb-5 max-w-[1500px] rounded-xl border px-4 py-2.5 text-center text-[13px]"
              style={{
                background: "var(--danger-soft)",
                borderColor: "var(--danger)",
                color: "var(--danger)",
              }}
            >
              {error}
            </div>
          )}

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
                  that there is not enough width for both, so the Preview button
                  swaps between them instead. */}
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
                  className={[preview ? "" : "hidden xl:block", "xl:sticky xl:top-6"].join(
                    " ",
                  )}
                >
                  <div
                    className="overflow-hidden rounded-[18px]"
                    style={{ boxShadow: "var(--shadow-card)" }}
                  >
                    <InvoiceDocument invoice={invoice} totals={totals} />
                  </div>
                  <p className="no-print mt-3 text-center text-xs text-text-faint">
                    This is exactly how your PDF will look.
                  </p>
                </div>
              </div>
            </div>
          )}
        </section>

        <footer className="px-5 pb-12 sm:px-8">
          <div className="panel mx-auto flex max-w-[1500px] flex-wrap items-center gap-x-7 gap-y-3 px-5 py-5 text-[12.5px]">
            <Logo compact />
            <span className="text-text-faint">
              © {new Date().getFullYear()} AI Invoice Generator
            </span>
            <a
              href="/help"
              className="ml-auto text-text-muted transition hover:text-text"
            >
              Help
            </a>
            <a href="/history" className="text-text-muted transition hover:text-text">
              History
            </a>
          </div>
        </footer>
      </div>
    </>
  );
}
