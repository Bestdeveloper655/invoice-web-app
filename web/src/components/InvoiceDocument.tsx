"use client";

import { formatAmount, lineAmount } from "@/lib/invoice/money";
import type { Invoice, Party, Totals } from "@/lib/invoice/types";

/**
 * The invoice preview — read-only by design.
 *
 * This is the one component that must stay in lockstep with
 * api/app/templates/invoice.html: it is what the user is told the PDF will look
 * like. Editing lives in InvoiceForm precisely so this can be a faithful
 * rendering rather than a compromise between document and form.
 *
 * Any change here needs the same change in the Jinja template, and the way to
 * check is to generate a PDF and compare — not to eyeball it.
 */
export function InvoiceDocument({
  invoice,
  totals,
}: {
  invoice: Invoice;
  totals: Totals;
}) {
  const { currency } = invoice;
  const money = (minor: number) => formatAmount(minor, currency);

  return (
    <article className="sheet mx-auto w-full rounded-xl px-6 py-8 text-[13px] leading-relaxed sm:px-12 sm:py-12">
      <header className="mb-8 flex items-start justify-between gap-8">
        <div className="min-w-0 flex-1">
          {invoice.logo_data_uri && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={invoice.logo_data_uri}
              alt=""
              className="mb-4 max-h-16 max-w-[190px] object-contain"
            />
          )}
          <h1 className="text-[28px] font-bold leading-none tracking-tight">Invoice</h1>
        </div>

        <div className="shrink-0 text-right text-[12px] text-[color:var(--ink-soft)]">
          <div className="font-semibold text-[color:var(--ink)]">{invoice.number}</div>
          {invoice.issue_date && <div>Issued {invoice.issue_date}</div>}
          {invoice.due_date && <div>Due {invoice.due_date}</div>}
          {invoice.payment_terms && <div>{invoice.payment_terms}</div>}
        </div>
      </header>

      <div className="mb-8 grid grid-cols-2 gap-10">
        <PartyBlock label="From" party={invoice.sender} />
        <PartyBlock label="Bill to" party={invoice.client} />
      </div>

      <table className="mb-5 w-full border-collapse">
        <thead>
          <tr className="border-b-2 border-[color:var(--rule-strong)] text-[10px] uppercase tracking-wider text-[color:var(--ink-soft)]">
            <th className="pb-2 text-left font-medium">Description</th>
            <th className="w-[64px] pb-2 pl-3 text-right font-medium">Qty</th>
            <th className="w-[96px] pb-2 pl-3 text-right font-medium">Rate</th>
            <th className="w-[104px] pb-2 pl-3 text-right font-medium">Amount</th>
          </tr>
        </thead>
        <tbody>
          {invoice.items.map((item) => (
            <tr key={item.id} className="border-b border-[color:var(--rule)] align-top">
              <td className="py-2 pr-2">
                {item.description || (
                  <span className="text-[color:var(--ink-faint)]">—</span>
                )}
              </td>
              <td className="py-2 pl-3 text-right tabular-nums">
                {trimQuantity(item.quantity)}
              </td>
              <td className="py-2 pl-3 text-right tabular-nums">
                {money(item.rate_minor)}
              </td>
              <td className="py-2 pl-3 text-right tabular-nums">
                {money(lineAmount(item.quantity, item.rate_minor))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="flex justify-end">
        <table className="w-[300px] tabular-nums">
          <tbody>
            <Row label="Subtotal" value={money(totals.subtotal_minor)} />

            {totals.discount_minor !== 0 && (
              <Row
                label={`Discount${percentSuffix(invoice.discount)}`}
                value={`-${money(totals.discount_minor)}`}
              />
            )}
            {totals.tax_minor !== 0 && (
              <Row
                label={`Tax${percentSuffix(invoice.tax)}`}
                value={money(totals.tax_minor)}
              />
            )}
            {totals.shipping_minor !== 0 && (
              <Row label="Shipping" value={money(totals.shipping_minor)} />
            )}

            <Row
              label="Total"
              value={`${currency} ${money(totals.total_minor)}`}
              className="border-t border-[color:var(--rule)]"
            />
            {totals.amount_paid_minor !== 0 && (
              <Row
                label="Amount paid"
                value={`-${money(totals.amount_paid_minor)}`}
              />
            )}
            <Row
              label="Balance due"
              value={`${currency} ${money(totals.balance_due_minor)}`}
              className="border-t-2 border-[color:var(--rule-strong)] text-[15px] font-bold"
            />
          </tbody>
        </table>
      </div>

      {(invoice.notes || invoice.terms) && (
        <footer className="mt-9 grid grid-cols-2 gap-10 text-[12px]">
          <FooterBlock label="Notes" text={invoice.notes} />
          <FooterBlock label="Terms" text={invoice.terms} />
        </footer>
      )}
    </article>
  );
}

/** "17" -> " (17%)", matching the template's `pct()` filter. */
function percentSuffix(adjustment: Invoice["tax"]): string {
  if (adjustment.type !== "percent") return "";
  const value = adjustment.value.trim();
  if (!value || value === "0") return "";
  return ` (${value}%)`;
}

function PartyBlock({ label, party }: { label: string; party: Party }) {
  const lines = [party.address, party.email, party.phone, party.tax_number]
    .filter(Boolean)
    .join("\n");

  return (
    <section>
      <div className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-[color:var(--ink-soft)]">
        {label}
      </div>
      <div className="font-semibold">
        {party.name || <span className="text-[color:var(--ink-faint)]">—</span>}
      </div>
      {lines && (
        <p className="whitespace-pre-line text-[color:var(--ink-soft)]">{lines}</p>
      )}
    </section>
  );
}

function Row({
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
      <td className="py-1.5 pr-3 text-[color:var(--ink-soft)]">{label}</td>
      <td className="py-1.5 text-right">{value}</td>
    </tr>
  );
}

function FooterBlock({ label, text }: { label: string; text: string }) {
  if (!text) return <div />;
  return (
    <section>
      <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-[color:var(--ink-soft)]">
        {label}
      </div>
      <p className="whitespace-pre-line text-[color:var(--ink-soft)]">{text}</p>
    </section>
  );
}

/** 3.00 -> "3", 1.50 -> "1.5" — matches the renderer's `_quantity`. */
function trimQuantity(value: string): string {
  const text = value.trim();
  if (!text) return "0";
  if (!text.includes(".")) return text;
  const trimmed = text.replace(/0+$/, "").replace(/\.$/, "");
  return trimmed || "0";
}
