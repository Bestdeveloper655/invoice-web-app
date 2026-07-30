"use client";

import { useRef } from "react";

import { CURRENCIES } from "@/lib/invoice/currencies";
import { formatAmount, lineAmount } from "@/lib/invoice/money";
import type { Invoice, LineItem, Party, Totals } from "@/lib/invoice/types";
import { InlineDate, InlineMoney, InlineText, InlineTextArea } from "./inline/Inline";

const MAX_LOGO_BYTES = 2 * 1024 * 1024;

/**
 * The invoice, as a single editable document.
 *
 * There is no separate form: you type directly onto the sheet. `editable`
 * switches every field between an input and plain text, which means the
 * preview is the same layout by construction rather than by discipline.
 */
export function InvoiceDocument({
  invoice,
  totals,
  editable,
  onUpdate,
  onUpdateItem,
  onAddItem,
  onRemoveItem,
  onMoveItem,
}: {
  invoice: Invoice;
  totals: Totals;
  editable: boolean;
  onUpdate: (patch: Partial<Invoice>) => void;
  onUpdateItem: (id: string, patch: Partial<LineItem>) => void;
  onAddItem: () => void;
  onRemoveItem: (id: string) => void;
  onMoveItem: (id: string, direction: -1 | 1) => void;
}) {
  const { currency } = invoice;
  const money = (minor: number) => formatAmount(minor, currency);

  const patchParty = (key: "sender" | "client") => (patch: Partial<Party>) =>
    onUpdate({ [key]: { ...invoice[key], ...patch } } as Partial<Invoice>);

  return (
    <article className="sheet mx-auto w-full max-w-[820px] rounded-lg px-5 py-8 text-[13.5px] leading-relaxed shadow-lg sm:px-14 sm:py-14">
      {/* Stacks below ~640px: the meta block needs a fixed width to keep its
          labels and values aligned, which does not fit beside the title on a
          phone. */}
      <header className="mb-9 flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between sm:gap-8">
        <div className="min-w-0 flex-1">
          <LogoSlot
            value={invoice.logo_data_uri}
            editable={editable}
            onChange={(logo_data_uri) => onUpdate({ logo_data_uri })}
          />
          <h1 className="text-[30px] font-bold leading-none tracking-tight">Invoice</h1>
        </div>

        <div className="w-full shrink-0 text-right text-[12.5px] text-[color:var(--ink-soft)] sm:w-[260px]">
          <MetaRow label="Number" editable={editable}>
            <InlineText
              value={invoice.number}
              onChange={(number) => onUpdate({ number })}
              placeholder="INV-0001"
              editable={editable}
              align="right"
              className="font-semibold text-[color:var(--ink)]"
            />
          </MetaRow>
          {/* The label prefixes the value in preview so this block reads the
              same as the PDF template, which renders "Issued <date>". */}
          <MetaRow label="Issued" editable={editable} previewLabel="Issued">
            <InlineDate
              value={invoice.issue_date}
              onChange={(issue_date) => onUpdate({ issue_date })}
              editable={editable}
            />
          </MetaRow>
          <MetaRow label="Due" editable={editable} previewLabel="Due">
            <InlineDate
              value={invoice.due_date}
              onChange={(due_date) => onUpdate({ due_date })}
              editable={editable}
            />
          </MetaRow>
          <MetaRow label="Terms" editable={editable} hideEmptyInPreview={!invoice.payment_terms}>
            <InlineText
              value={invoice.payment_terms}
              onChange={(payment_terms) => onUpdate({ payment_terms })}
              placeholder="Net 15"
              editable={editable}
              align="right"
            />
          </MetaRow>
          {editable && (
            <MetaRow label="Currency" editable>
              <select
                value={currency}
                onChange={(e) => onUpdate({ currency: e.target.value })}
                className="field w-full cursor-pointer pr-1 text-right"
              >
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
            </MetaRow>
          )}
        </div>
      </header>

      <div className="mb-9 grid grid-cols-1 gap-7 sm:grid-cols-2 sm:gap-10">
        <PartyBlock
          label="From"
          party={invoice.sender}
          editable={editable}
          onChange={patchParty("sender")}
        />
        <PartyBlock
          label="Bill to"
          party={invoice.client}
          editable={editable}
          onChange={patchParty("client")}
        />
      </div>

      <table className="mb-5 w-full border-collapse">
        <thead>
          <tr className="border-b-2 border-[color:var(--rule-strong)] text-[10.5px] uppercase tracking-wider text-[color:var(--ink-soft)]">
            <th className="pb-2 text-left font-medium">Description</th>
            <th className="w-[72px] pb-2 pl-3 text-right font-medium">Qty</th>
            <th className="w-[110px] pb-2 pl-3 text-right font-medium">Rate</th>
            <th className="w-[120px] pb-2 pl-3 text-right font-medium">Amount</th>
            {editable && <th className="w-[76px]" />}
          </tr>
        </thead>
        <tbody>
          {invoice.items.map((item, index) => (
            <tr key={item.id} className="group border-b border-[color:var(--rule)] align-top">
              <td className="py-1.5 pr-2">
                <InlineText
                  value={item.description}
                  onChange={(description) => onUpdateItem(item.id, { description })}
                  placeholder="Description of work"
                  editable={editable}
                />
              </td>
              <td className="py-1.5 pl-3 text-right tabular-nums">
                <InlineText
                  value={item.quantity}
                  onChange={(quantity) => onUpdateItem(item.id, { quantity })}
                  placeholder="1"
                  editable={editable}
                  align="right"
                  className="tabular-nums"
                />
              </td>
              <td className="py-1.5 pl-3 text-right tabular-nums">
                <InlineMoney
                  minor={item.rate_minor}
                  currency={currency}
                  onChange={(rate_minor) => onUpdateItem(item.id, { rate_minor })}
                  editable={editable}
                />
              </td>
              <td className="py-2 pl-3 text-right tabular-nums">
                {money(lineAmount(item.quantity, item.rate_minor))}
              </td>
              {editable && (
                <td className="py-1.5 pl-2">
                  <div className="flex justify-end gap-0.5 opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100">
                    <RowButton
                      label="Move up"
                      disabled={index === 0}
                      onClick={() => onMoveItem(item.id, -1)}
                    >
                      ↑
                    </RowButton>
                    <RowButton
                      label="Move down"
                      disabled={index === invoice.items.length - 1}
                      onClick={() => onMoveItem(item.id, 1)}
                    >
                      ↓
                    </RowButton>
                    <RowButton label="Remove row" onClick={() => onRemoveItem(item.id)}>
                      ×
                    </RowButton>
                  </div>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>

      {editable && (
        <button
          type="button"
          onClick={onAddItem}
          className="mb-6 rounded px-1.5 py-1 text-[12.5px] font-medium text-[#4f46c9] transition hover:bg-[#eeecfb]"
        >
          + Add line item
        </button>
      )}

      <div className="flex justify-end">
        <table className="w-[320px] tabular-nums">
          <tbody>
            <TotalRow label="Subtotal" value={money(totals.subtotal_minor)} />

            <AdjustmentRow
              label="Discount"
              adjustment={invoice.discount}
              amountMinor={totals.discount_minor}
              currency={currency}
              editable={editable}
              negative
              onChange={(discount) => onUpdate({ discount })}
            />
            <AdjustmentRow
              label="Tax"
              adjustment={invoice.tax}
              amountMinor={totals.tax_minor}
              currency={currency}
              editable={editable}
              onChange={(tax) => onUpdate({ tax })}
            />

            {(editable || totals.shipping_minor !== 0) && (
              <tr>
                <td className="py-1 pr-3 text-[color:var(--ink-soft)]">Shipping</td>
                <td className="py-1 text-right">
                  <InlineMoney
                    minor={invoice.shipping_minor}
                    currency={currency}
                    onChange={(shipping_minor) => onUpdate({ shipping_minor })}
                    editable={editable}
                  />
                </td>
              </tr>
            )}

            <tr className="border-t border-[color:var(--rule)]">
              <td className="pt-2 pr-3 text-[color:var(--ink-soft)]">Total</td>
              <td className="pt-2 text-right font-medium">
                {currency} {money(totals.total_minor)}
              </td>
            </tr>

            {(editable || totals.amount_paid_minor !== 0) && (
              <tr>
                <td className="py-1 pr-3 text-[color:var(--ink-soft)]">Amount paid</td>
                <td className="py-1 text-right">
                  <InlineMoney
                    minor={invoice.amount_paid_minor}
                    currency={currency}
                    onChange={(amount_paid_minor) => onUpdate({ amount_paid_minor })}
                    editable={editable}
                  />
                </td>
              </tr>
            )}

            <tr className="border-t-2 border-[color:var(--rule-strong)]">
              <td className="pt-2.5 pr-3 text-[15px] font-bold">Balance due</td>
              <td className="pt-2.5 text-right text-[15px] font-bold">
                {currency} {money(totals.balance_due_minor)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {(editable || invoice.notes || invoice.terms) && (
        <footer className="mt-10 grid grid-cols-1 gap-7 text-[12.5px] sm:grid-cols-2 sm:gap-10">
          <FooterBlock
            label="Notes"
            value={invoice.notes}
            placeholder="Thank you for your business."
            editable={editable}
            onChange={(notes) => onUpdate({ notes })}
          />
          <FooterBlock
            label="Terms"
            value={invoice.terms}
            placeholder="Payment due within 15 days."
            editable={editable}
            onChange={(terms) => onUpdate({ terms })}
          />
        </footer>
      )}
    </article>
  );
}

function MetaRow({
  label,
  editable,
  children,
  previewLabel,
  hideEmptyInPreview = false,
}: {
  label: string;
  editable: boolean;
  children: React.ReactNode;
  /** Prefixed to the value in preview, to match the PDF's "Issued <date>". */
  previewLabel?: string;
  hideEmptyInPreview?: boolean;
}) {
  if (!editable) {
    if (hideEmptyInPreview) return null;
    return (
      <div className="mb-0.5">
        {previewLabel && <span>{previewLabel} </span>}
        {children}
      </div>
    );
  }

  return (
    <div className="mb-0.5 flex items-baseline justify-end gap-2">
      <span className="text-[10px] uppercase tracking-wider text-[color:var(--ink-faint)]">
        {label}
      </span>
      <div className="w-[160px]">{children}</div>
    </div>
  );
}

function PartyBlock({
  label,
  party,
  editable,
  onChange,
}: {
  label: string;
  party: Party;
  editable: boolean;
  onChange: (patch: Partial<Party>) => void;
}) {
  const detailLines = [party.address, party.email, party.phone, party.tax_number]
    .filter(Boolean)
    .join("\n");

  return (
    <section>
      <div className="mb-1.5 text-[10.5px] font-medium uppercase tracking-wider text-[color:var(--ink-soft)]">
        {label}
      </div>
      <InlineText
        value={party.name}
        onChange={(name) => onChange({ name })}
        placeholder={label === "From" ? "Your business name" : "Client name"}
        editable={editable}
        className="font-semibold"
      />
      {editable ? (
        <>
          <InlineTextArea
            value={party.address}
            onChange={(address) => onChange({ address })}
            placeholder="Address"
            editable
            className="text-[color:var(--ink-soft)]"
          />
          <InlineText
            value={party.email}
            onChange={(email) => onChange({ email })}
            placeholder="Email"
            editable
            className="text-[color:var(--ink-soft)]"
          />
          <InlineText
            value={party.phone}
            onChange={(phone) => onChange({ phone })}
            placeholder="Phone"
            editable
            className="text-[color:var(--ink-soft)]"
          />
          <InlineText
            value={party.tax_number}
            onChange={(tax_number) => onChange({ tax_number })}
            placeholder="Tax / NTN"
            editable
            className="text-[color:var(--ink-soft)]"
          />
        </>
      ) : (
        detailLines && (
          <p className="whitespace-pre-line text-[color:var(--ink-soft)]">{detailLines}</p>
        )
      )}
    </section>
  );
}

const ADJUSTMENT_MODES = [
  { value: "none", label: "off" },
  { value: "percent", label: "%" },
  { value: "flat", label: "amt" },
] as const;

/**
 * Tax and discount live in the totals block rather than a separate panel, so
 * the whole invoice stays on one surface.
 */
function AdjustmentRow({
  label,
  adjustment,
  amountMinor,
  currency,
  editable,
  negative = false,
  onChange,
}: {
  label: string;
  adjustment: Invoice["tax"];
  amountMinor: number;
  currency: string;
  editable: boolean;
  negative?: boolean;
  onChange: (a: Invoice["tax"]) => void;
}) {
  const active = adjustment.type !== "none";

  if (!editable) {
    if (!active || amountMinor === 0) return null;
    return (
      <tr>
        <td className="py-1 pr-3 text-[color:var(--ink-soft)]">
          {label}
          {adjustment.type === "percent" && ` (${adjustment.value}%)`}
        </td>
        <td className="py-1 text-right">
          {negative && "-"}
          {formatAmount(amountMinor, currency)}
        </td>
      </tr>
    );
  }

  return (
    <tr>
      <td className="py-1 pr-3">
        <div className="flex items-center gap-1.5">
          <span className="text-[color:var(--ink-soft)]">{label}</span>
          <div className="flex overflow-hidden rounded border border-[color:var(--rule)] text-[10px]">
            {ADJUSTMENT_MODES.map((mode) => (
              <button
                key={mode.value}
                type="button"
                onClick={() => onChange({ type: mode.value, value: "0" })}
                className={
                  adjustment.type === mode.value
                    ? "px-1.5 py-0.5 font-medium text-white"
                    : "px-1.5 py-0.5 text-[color:var(--ink-soft)] hover:bg-[#f5f2ed]"
                }
                style={
                  adjustment.type === mode.value
                    ? { background: "#4f46c9" }
                    : undefined
                }
              >
                {mode.label}
              </button>
            ))}
          </div>
          {adjustment.type === "percent" && (
            <input
              inputMode="decimal"
              value={adjustment.value === "0" ? "" : adjustment.value}
              placeholder="0"
              onChange={(e) =>
                onChange({ type: "percent", value: e.target.value })
              }
              className="field w-12 text-right tabular-nums"
            />
          )}
        </div>
      </td>
      <td className="py-1 text-right">
        {adjustment.type === "flat" ? (
          <InlineMoney
            minor={Number(adjustment.value) || 0}
            currency={currency}
            onChange={(minor) => onChange({ type: "flat", value: String(minor) })}
            editable
          />
        ) : (
          <span className={active ? "" : "text-[color:var(--ink-faint)]"}>
            {negative && active && amountMinor !== 0 ? "-" : ""}
            {formatAmount(amountMinor, currency)}
          </span>
        )}
      </td>
    </tr>
  );
}

function TotalRow({ label, value }: { label: string; value: string }) {
  return (
    <tr>
      <td className="py-1 pr-3 text-[color:var(--ink-soft)]">{label}</td>
      <td className="py-1 text-right">{value}</td>
    </tr>
  );
}

function FooterBlock({
  label,
  value,
  placeholder,
  editable,
  onChange,
}: {
  label: string;
  value: string;
  placeholder: string;
  editable: boolean;
  onChange: (v: string) => void;
}) {
  if (!editable && !value) return <div />;
  return (
    <section>
      <div className="mb-1 text-[10.5px] font-medium uppercase tracking-wider text-[color:var(--ink-soft)]">
        {label}
      </div>
      <InlineTextArea
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        editable={editable}
        className="text-[color:var(--ink-soft)]"
      />
    </section>
  );
}

function RowButton({
  children,
  label,
  onClick,
  disabled,
}: {
  children: React.ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="flex h-5 w-5 items-center justify-center rounded text-[11px] text-[color:var(--ink-faint)] transition hover:bg-[#f0ece6] hover:text-[color:var(--ink)] disabled:opacity-25 disabled:hover:bg-transparent"
    >
      {children}
    </button>
  );
}

function LogoSlot({
  value,
  editable,
  onChange,
}: {
  value: string | null;
  editable: boolean;
  onChange: (v: string | null) => void;
}) {
  const input = useRef<HTMLInputElement>(null);

  if (!editable) {
    return value ? (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img src={value} alt="" className="mb-4 max-h-16 max-w-[190px] object-contain" />
    ) : null;
  }

  return (
    <div className="mb-4">
      {value ? (
        <div className="group/logo relative inline-block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={value} alt="" className="max-h-16 max-w-[190px] object-contain" />
          <button
            type="button"
            onClick={() => onChange(null)}
            className="absolute -right-2 -top-2 hidden h-5 w-5 items-center justify-center rounded-full bg-[color:var(--ink)] text-[11px] text-white group-hover/logo:flex"
            aria-label="Remove logo"
          >
            ×
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="rounded border border-dashed border-[color:var(--rule)] px-3 py-2 text-[11.5px] text-[color:var(--ink-faint)] transition hover:border-[color:var(--ink-faint)] hover:text-[color:var(--ink-soft)]"
        >
          + Add logo
        </button>
      )}
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          if (file.size > MAX_LOGO_BYTES) {
            alert("Logo must be under 2 MB.");
            return;
          }
          const reader = new FileReader();
          reader.onload = () => onChange(String(reader.result));
          reader.readAsDataURL(file);
        }}
      />
    </div>
  );
}
