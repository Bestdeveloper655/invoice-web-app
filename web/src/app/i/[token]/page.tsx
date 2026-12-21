import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { InvoiceDocument } from "@/components/InvoiceDocument";
import type { DocumentStatus } from "@/lib/invoice/documents";
import type { SharedInvoice } from "@/lib/saved";

const API_ORIGIN = process.env.API_ORIGIN ?? "http://localhost:8000";

const STATUS_NOTES: Partial<Record<DocumentStatus, string>> = {
  paid: "This invoice is marked as paid.",
  overdue: "This invoice is past its due date.",
  expired: "This quote is past the date it was valid until.",
  accepted: "This has been accepted.",
  declined: "This has been declined.",
};

type Props = { params: Promise<{ token: string }> };

// The link is the only key to this page, so keep it out of search engines and
// out of the Referer header of anything clicked from here.
export const metadata: Metadata = {
  title: "Shared document",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

async function fetchShared(token: string): Promise<SharedInvoice> {
  const response = await fetch(`${API_ORIGIN}/share/${encodeURIComponent(token)}`, {
    cache: "no-store",
  });
  // 422 is a token that isn't even the right shape.
  if (response.status === 404 || response.status === 422) notFound();
  if (!response.ok) throw new Error(`Could not load the invoice (${response.status})`);
  return response.json();
}

export default async function SharedInvoicePage({ params }: Props) {
  const { token } = await params;
  const { invoice, totals, style, branded, status } = await fetchShared(token);

  return (
    <main className="mx-auto max-w-[820px] px-4 py-8 sm:py-12">
      <div className="mb-4 flex items-center justify-between gap-4">
        <p className="text-[13.5px] text-text-muted">
          {STATUS_NOTES[status]}
        </p>
        <a href={`/api/share/${token}/pdf`} className="btn btn-primary">
          Download PDF
        </a>
      </div>
      <div
        className="overflow-hidden rounded-[4px]"
        style={{ boxShadow: "var(--shadow-card)" }}
      >
        <InvoiceDocument invoice={invoice} totals={totals} style={style} branded={branded} />
      </div>
    </main>
  );
}
