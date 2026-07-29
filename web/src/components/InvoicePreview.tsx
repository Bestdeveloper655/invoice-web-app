"use client";

import { formatAmount, lineAmount } from "@/lib/invoice/money";
import type { Invoice, Party, Totals } from "@/lib/invoice/types";

/**
 * The live PDF-style preview.
 *
 * This deliberately mirrors api/app/templates/invoice.html. Today the two are
 * maintained in parallel; the intended end state is that Playwright prints
 * *this* component via a /print route so there is only one layout to keep
 * correct. Treat any divergence here as a bug, not a style choice.
 */
export function InvoicePreview({
  invoice,
  totals,
}: {
  invoice: Invoice;
  totals: Totals;
}) {
  const { currency } = invoice;
  const money = (minor: number) => formatAmount(minor, currency);

  return (
    <div className="mx-auto w-full max-w-[210mm] bg-white p-8 text-[13px] leading-relaxed text-slate-900 shadow-sm ring-1 ring-slate-200 sm:p-12">
      <header className="mb-8 flex items-start justify-between gap-6">
        <div>
          {invoice.logo_data_uri && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={invoice.logo_data_uri}
              alt=""
              className="mb-3 max-h-16 max-w-[200px] object-contain"
            />
          )}
          <h1 className="text-3xl font-bold tracking-tight">Invoice</h1>
        </div>
        <div className="text-right text-sm text-slate-600">
          <div className="font-semibold text-slate-900">{invoice.number}</div>
          {invoice.issue_date && <div>Issued {invoice.issue_date}</div>}
          {invoice.due_date && <div>Due {invoice.due_date}</div>}
          {invoice.payment_terms && <div>{invoice.payment_terms}</div>}
        </div>
      </header>

      <div className="mb-8 flex gap-10">
        <PartyBlock label="From" party={invoice.sender} />
        <PartyBlock label="Bill to" party={invoice.client} />
      </div>

      <table className="mb-5 w-full border-collapse">
        <thead>
          <tr className="border-b-2 border-slate-800 text-xs uppercase tracking-wide text-slate-500">
            <th className="pb-2 text-left font-medium">Description</th>
            <th className="pb-2 pl-4 text-right font-medium">Qty</th>
            <th className="pb-2 pl-4 text-right font-medium">Rate</th>
            <th className="pb-2 pl-4 text-right font-medium">Amount</th>
          </tr>
        </thead>
        <tbody>
          {invoice.items.map((item) => (
            <tr key={item.id} className="border-b border-slate-100">
              <td className="py-2.5 align-top">
                {item.description || (
                  <span className="text-slate-300">Description</span>
                )}
              </td>
              <td className="py-2.5 pl-4 text-right tabular-nums align-top">
                {trimQuantity(item.quantity)}
              </td>
              <td className="py-2.5 pl-4 text-right tabular-nums align-top">
                {money(item.rate_minor)}
              </td>
              <td className="py-2.5 pl-4 text-right tabular-nums align-top">
                {money(lineAmount(item.quantity, item.rate_minor))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="flex justify-end">
        <table className="w-[280px] tabular-nums">
          <tbody>
            <TotalRow label="Subtotal" value={money(totals.subtotal_minor)} />
            {totals.discount_minor !== 0 && (
              <TotalRow label="Discount" value={`-${money(totals.discount_minor)}`} />
            )}
            {totals.tax_minor !== 0 && (
              <TotalRow label="Tax" value={money(totals.tax_minor)} />
            )}
            {totals.shipping_minor !== 0 && (
              <TotalRow label="Shipping" value={money(totals.shipping_minor)} />
            )}
            <TotalRow
              label="Total"
              value={`${currency} ${money(totals.total_minor)}`}
              className="border-t border-slate-200"
            />
            {totals.amount_paid_minor !== 0 && (
              <TotalRow
                label="Amount paid"
                value={`-${money(totals.amount_paid_minor)}`}
              />
            )}
            <TotalRow
              label="Balance due"
              value={`${currency} ${money(totals.balance_due_minor)}`}
              className="border-t-2 border-slate-800 text-base font-bold"
            />
          </tbody>
        </table>
      </div>

      {(invoice.notes || invoice.terms) && (
        <footer className="mt-10 flex gap-10 text-sm">
          {invoice.notes && <FooterBlock label="Notes" text={invoice.notes} />}
          {invoice.terms && <FooterBlock label="Terms" text={invoice.terms} />}
        </footer>
      )}
    </div>
  );
}

function PartyBlock({ label, party }: { label: string; party: Party }) {
  const lines = [party.address, party.email, party.phone, party.tax_number]
    .filter(Boolean)
    .join("\n");

  return (
    <div className="flex-1">
      <div className="mb-1.5 text-xs font-medium uppercase tracking-wide text-slate-500">
        {label}
      </div>
      <div className="font-semibold">
        {party.name || <span className="text-slate-300">Name</span>}
      </div>
      {lines && (
        <p className="whitespace-pre-line text-sm text-slate-600">{lines}</p>
      )}
    </div>
  );
}

function TotalRow({
  label,
  value,
  className = "",
}: {
  label: string;
  value: string;
  className?: string;
}) {
  return (
    <tr className={className}>
      <td className="py-1.5">{label}</td>
      <td className="py-1.5 text-right">{value}</td>
    </tr>
  );
}

function FooterBlock({ label, text }: { label: string; text: string }) {
  return (
    <section className="flex-1">
      <div className="mb-1.5 text-xs font-medium uppercase tracking-wide text-slate-500">
        {label}
      </div>
      <p className="whitespace-pre-line text-slate-600">{text}</p>
    </section>
  );
}

/** 3.00 -> "3", 1.50 -> "1.5" — matches the renderer's `_quantity`. */
function trimQuantity(value: string): string {
  const text = value.trim();
  if (!text.includes(".")) return text || "0";
  const trimmed = text.replace(/0+$/, "").replace(/\.$/, "");
  return trimmed || "0";
}
