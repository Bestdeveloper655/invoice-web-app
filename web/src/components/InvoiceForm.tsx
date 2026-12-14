"use client";

import { useState, type ReactNode } from "react";

import { LogoField, PartyFields } from "@/components/SenderFields";
import { CURRENCIES } from "@/lib/invoice/currencies";
import { KINDS, labels, LANGUAGES, paymentHost } from "@/lib/invoice/documents";
import { formatAmount, lineAmount, toMajorString, toMinor } from "@/lib/invoice/money";
import {
  DOCUMENT_TYPES,
  type Adjustment,
  type DocumentType,
  type Invoice,
  type LineItem,
  type Party,
  type Totals,
} from "@/lib/invoice/types";
import type { LocalState } from "@/lib/useInvoice";

/**
 * The editing form.
 *
 * Kept deliberately separate from the preview: this is a form with visible,
 * boxed controls on its own calm surface, while the preview stays a faithful
 * rendering of the PDF. Only the preview has to match the generated document —
 * this side is free to be laid out for typing speed instead.
 */
export function InvoiceForm({
  invoice,
  totals,
  localState,
  billToExtra,
  onImprove,
  typeLocked,
  onUpdate,
  onType,
  onCurrency,
  onUpdateItem,
  onAddItem,
  onRemoveItem,
  onMoveItem,
}: {
  invoice: Invoice;
  totals: Totals;
  localState: LocalState;
  /** Saved-client controls, shown above the Bill to fields. */
  billToExtra?: ReactNode;
  /** Rewrite a line's description with AI. Absent when AI isn't available. */
  onImprove?: (text: string) => Promise<string>;
  /** A saved document keeps its type. Converting it makes a new one. */
  typeLocked: boolean;
  onUpdate: (patch: Partial<Invoice>) => void;
  onType: (type: DocumentType) => void;
  onCurrency: (currency: string) => void;
  onUpdateItem: (id: string, patch: Partial<LineItem>) => void;
  onAddItem: () => void;
  onRemoveItem: (id: string) => void;
  onMoveItem: (id: string, direction: -1 | 1) => void;
}) {
  const { currency } = invoice;
  const money = (minor: number) => formatAmount(minor, currency);
  const kind = KINDS[invoice.type];
  const words = labels("en", invoice.type);
  const isInvoice = invoice.type === "invoice";
  const badLink = invoice.payment_url.trim() !== "" && !paymentHost(invoice.payment_url);

  const patchParty = (key: "sender" | "client") => (patch: Partial<Party>) =>
    onUpdate({ [key]: { ...invoice[key], ...patch } } as Partial<Invoice>);

  return (
    <div className="form-card p-5 sm:p-9">
      <div className="mb-5 flex items-center justify-between">
        <b className="text-[14.5px]">Your {kind.label.toLowerCase()}</b>
        <span className="saved-tick" aria-live="polite">
          {localState === "saving"
            ? "Saving…"
            : localState === "saved"
              ? "Saved in this browser"
              : ""}
        </span>
      </div>

      <header className="mb-7 flex flex-col gap-6 sm:flex-row sm:justify-between">
        <LogoField
          value={invoice.logo_data_uri}
          onChange={(logo_data_uri) => onUpdate({ logo_data_uri })}
        />

        <div className="w-full sm:w-[280px]">
          <div className="display text-right text-[26px] font-extrabold uppercase leading-tight tracking-[0.04em]">
            {kind.label}
          </div>
          <div className="mt-3.5">
            <MetaRow label="Type" htmlFor="document-type">
              <select
                id="document-type"
                className="input disabled:opacity-60"
                value={invoice.type}
                disabled={typeLocked}
                onChange={(e) => onType(e.target.value as DocumentType)}
              >
                {DOCUMENT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {KINDS[type].label}
                  </option>
                ))}
              </select>
            </MetaRow>
            <MetaRow label="Number" htmlFor="invoice-number">
              <input
                id="invoice-number"
                className="input"
                value={invoice.number}
                placeholder={kind.firstNumber}
                onChange={(e) => onUpdate({ number: e.target.value })}
              />
            </MetaRow>
          </div>
        </div>
      </header>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2">
        <div className="min-w-0">
          <PartyFields
            label="Who is this from?"
            idPrefix="sender"
            party={invoice.sender}
            onChange={patchParty("sender")}
          />
          <div className="mt-5">
            <PartyFields
              label={words.party}
              idPrefix="client"
              party={invoice.client}
              onChange={patchParty("client")}
              extra={billToExtra}
            />
          </div>
        </div>

        <div>
          <MetaRow label="Date" htmlFor="issue-date">
            <input
              id="issue-date"
              type="date"
              className="input"
              value={invoice.issue_date ?? ""}
              onChange={(e) => onUpdate({ issue_date: e.target.value || null })}
            />
          </MetaRow>
          <MetaRow label="Payment terms" htmlFor="payment-terms">
            <input
              id="payment-terms"
              className="input"
              placeholder="Net 15"
              value={invoice.payment_terms}
              onChange={(e) => onUpdate({ payment_terms: e.target.value })}
            />
          </MetaRow>
          {words.date && (
            <MetaRow label={isInvoice ? "Due date" : words.date} htmlFor="due-date">
              <input
                id="due-date"
                type="date"
                className="input"
                value={invoice.due_date ?? ""}
                onChange={(e) => onUpdate({ due_date: e.target.value || null })}
              />
            </MetaRow>
          )}
          <MetaRow label="Currency" htmlFor="currency">
            <select
              id="currency"
              className="input"
              value={currency}
              onChange={(e) => onCurrency(e.target.value)}
            >
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.name}
                </option>
              ))}
            </select>
          </MetaRow>
          <MetaRow label="Language" htmlFor="language">
            <select
              id="language"
              className="input"
              value={invoice.language}
              onChange={(e) => onUpdate({ language: e.target.value })}
            >
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.name}
                </option>
              ))}
            </select>
          </MetaRow>
          <p className="text-[12px] leading-snug" style={{ color: "var(--form-label)" }}>
            Language changes the printed headings. What you type stays as it is.
          </p>
        </div>
      </div>

      <section className="mt-6">
        <div className="items-wrap">
          <div
            className={`items-head hidden px-3.5 py-2.5 text-[12px] font-semibold ${ROW_GRID}`}
          >
            <span>Item</span>
            <span className="text-right">Qty</span>
            <span className="text-right">Rate</span>
            <span className="text-right">Amount</span>
          </div>

          {invoice.items.map((item, index) => (
            <ItemRow
              key={item.id}
              item={item}
              index={index}
              count={invoice.items.length}
              currency={currency}
              onImprove={onImprove}
              onUpdate={(patch) => onUpdateItem(item.id, patch)}
              onMove={(direction) => onMoveItem(item.id, direction)}
              onRemove={() => onRemoveItem(item.id)}
            />
          ))}
        </div>

        <button
          type="button"
          onClick={onAddItem}
          className="dashed-btn mt-3 w-full py-2.5 text-[13.5px]"
        >
          + Line item
        </button>
      </section>

      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2">
        <div className="min-w-0">
          <label className="input-label" htmlFor="notes">
            Notes
          </label>
          <textarea
            id="notes"
            className="input"
            placeholder="Any relevant information not already covered"
            value={invoice.notes}
            onChange={(e) => onUpdate({ notes: e.target.value })}
          />
          <div className="mt-4">
            <label className="input-label" htmlFor="terms">
              Terms
            </label>
            <textarea
              id="terms"
              className="input"
              placeholder="Late fees, payment methods, delivery schedule"
              value={invoice.terms}
              onChange={(e) => onUpdate({ terms: e.target.value })}
            />
          </div>
          {isInvoice && (
            <div className="mt-4">
              <label className="input-label" htmlFor="payment-url">
                Payment link
              </label>
              <input
                id="payment-url"
                type="url"
                inputMode="url"
                className="input"
                placeholder="https://"
                maxLength={500}
                aria-invalid={badLink}
                aria-describedby="payment-url-help"
                value={invoice.payment_url}
                onChange={(e) => onUpdate({ payment_url: e.target.value })}
              />
              <p
                id="payment-url-help"
                className="mt-1.5 text-[12px]"
                style={{ color: badLink ? "var(--danger)" : "var(--form-label)" }}
              >
                {badLink
                  ? "Enter a full address starting with https://"
                  : "From PayPal, Wise, your bank or similar. Adds a Pay online button."}
              </p>
            </div>
          )}
        </div>

        <dl className="totals-card min-w-0 px-4 py-4 text-[13.5px]">
          <TotalRow label="Subtotal" value={money(totals.subtotal_minor)} />

          <AdjustmentField
            label="Discount"
            adjustment={invoice.discount}
            amountMinor={totals.discount_minor}
            currency={currency}
            onChange={(discount) => onUpdate({ discount })}
          />
          <AdjustmentField
            label="Tax"
            adjustment={invoice.tax}
            amountMinor={totals.tax_minor}
            currency={currency}
            onChange={(tax) => onUpdate({ tax })}
          />

          <div className="flex items-center justify-between gap-3 py-1.5">
            <dt style={{ color: "var(--form-label)" }}>Shipping</dt>
            <dd className="w-[6.25rem]">
              <MoneyField
                label="Shipping"
                minor={invoice.shipping_minor}
                currency={currency}
                onChange={(shipping_minor) => onUpdate({ shipping_minor })}
                compact
              />
            </dd>
          </div>

          {isInvoice && (
            <div className="flex items-center justify-between gap-3 py-1.5">
              <dt style={{ color: "var(--form-label)" }}>Amount paid</dt>
              <dd className="w-[6.25rem]">
                <MoneyField
                  label="Amount paid"
                  minor={invoice.amount_paid_minor}
                  currency={currency}
                  onChange={(amount_paid_minor) => onUpdate({ amount_paid_minor })}
                  compact
                />
              </dd>
            </div>
          )}

          <div
            className="mt-2 flex items-center justify-between pt-3 text-[15px] font-bold"
            style={{ borderTop: "1px solid var(--form-border)" }}
          >
            <dt>Total</dt>
            <dd className="tabular-nums">
              {currency} {money(totals.total_minor)}
            </dd>
          </div>

          {isInvoice && (
            <div className="flex items-center justify-between pt-2 text-[15px] font-bold">
              <dt>Balance due</dt>
              <dd className="grand-total tabular-nums">
                {currency} {money(totals.balance_due_minor)}
              </dd>
            </div>
          )}
        </dl>
      </div>
    </div>
  );
}

/** Shared by the header and the rows so their columns line up. */
const ROW_GRID = "sm:grid sm:grid-cols-[1fr_5rem_6.875rem_6.875rem] sm:gap-2.5";

/**
 * One line item.
 *
 * On a phone the description takes the full width with the numbers beneath it.
 * Four columns side by side left it about 40px, too narrow to read a word.
 */
function ItemRow({
  item,
  index,
  count,
  currency,
  onImprove,
  onUpdate,
  onMove,
  onRemove,
}: {
  item: LineItem;
  index: number;
  count: number;
  currency: string;
  onImprove?: (text: string) => Promise<string>;
  onUpdate: (patch: Partial<LineItem>) => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
}) {
  const [improving, setImproving] = useState(false);
  const line = `line ${index + 1}`;

  async function improve() {
    if (!onImprove) return;
    setImproving(true);
    try {
      onUpdate({ description: await onImprove(item.description.trim()) });
    } catch {
      // The page shows the reason. The text stays as it was.
    } finally {
      setImproving(false);
    }
  }

  return (
    <div className="px-3.5 py-3" style={{ borderTop: "1px solid var(--form-panel-border)" }}>
      <div className={`grid grid-cols-[4rem_1fr_1fr] items-end gap-2.5 sm:items-center ${ROW_GRID}`}>
        <input
          className="input col-span-3 sm:col-span-1"
          aria-label={`Description, ${line}`}
          placeholder="Description of item or service"
          value={item.description}
          disabled={improving}
          onChange={(e) => onUpdate({ description: e.target.value })}
        />
        <Cell label="Qty">
          <input
            inputMode="decimal"
            aria-label="Quantity"
            className="input text-right tabular-nums"
            value={item.quantity}
            onChange={(e) => onUpdate({ quantity: e.target.value })}
          />
        </Cell>
        <Cell label="Rate">
          <MoneyField
            label="Rate"
            minor={item.rate_minor}
            currency={currency}
            onChange={(rate_minor) => onUpdate({ rate_minor })}
          />
        </Cell>
        <Cell label="Amount">
          <span className="block truncate text-right text-[13.5px] leading-[2.375rem] tabular-nums">
            {formatAmount(lineAmount(item.quantity, item.rate_minor), currency)}
          </span>
        </Cell>
      </div>

      <div className="mt-1.5 flex items-center gap-1">
        {onImprove && (
          <button
            type="button"
            onClick={improve}
            disabled={improving || !item.description.trim() || item.description.length > 500}
            aria-label={`Improve the description on ${line} with AI`}
            className="row-btn"
          >
            {improving ? "Improving…" : "✨ Improve"}
          </button>
        )}
        <span className="ml-auto" />
        <button
          type="button"
          onClick={() => onMove(-1)}
          disabled={index === 0}
          aria-label={`Move ${line} up`}
          className="row-btn"
        >
          ↑
        </button>
        <button
          type="button"
          onClick={() => onMove(1)}
          disabled={index === count - 1}
          aria-label={`Move ${line} down`}
          className="row-btn"
        >
          ↓
        </button>
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${line}`}
          className="row-btn"
        >
          ×
        </button>
      </div>
    </div>
  );
}

/** A caption above a number on phones, where there is no header row. */
function Cell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <span
        aria-hidden
        className="mb-1 block text-[11px] sm:hidden"
        style={{ color: "var(--form-label)" }}
      >
        {label}
      </span>
      {children}
    </div>
  );
}

/**
 * A label to the left of its control.
 *
 * `htmlFor` is not optional: without it a screen reader reads these selects and
 * date inputs as unlabelled, and the visible text beside them means nothing.
 */
function MetaRow({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div className="mb-2.5 grid grid-cols-[6.25rem_minmax(0,1fr)] items-center gap-2.5">
      <label htmlFor={htmlFor} className="text-[12.5px]" style={{ color: "var(--form-label)" }}>
        {label}
      </label>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/**
 * Shows major units, stores minor units.
 *
 * While the field has focus it shows exactly what was typed. Formatting on
 * every keystroke fights the person typing: "1" became "1.00" with the cursor
 * at the end, so "150" was read as "1.005" and stored as 1.01. The stored
 * amount still updates live; only the tidying-up waits for blur.
 */
function MoneyField({
  label,
  minor,
  currency,
  onChange,
  compact = false,
}: {
  label: string;
  minor: number;
  currency: string;
  onChange: (minor: number) => void;
  compact?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  return (
    <input
      inputMode="decimal"
      aria-label={label}
      className={`input text-right tabular-nums ${compact ? "h-[2rem] px-2.5" : ""}`}
      placeholder="0"
      value={draft ?? (minor === 0 ? "" : toMajorString(minor, currency))}
      onChange={(e) => {
        setDraft(e.target.value);
        onChange(toMinor(e.target.value, currency));
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

const MODES = [
  { value: "none", label: "Off" },
  { value: "percent", label: "%" },
  { value: "flat", label: "Amt" },
] as const;

function AdjustmentField({
  label,
  adjustment,
  amountMinor,
  currency,
  onChange,
}: {
  label: string;
  adjustment: Adjustment;
  amountMinor: number;
  currency: string;
  onChange: (a: Adjustment) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <dt className="flex flex-wrap items-center gap-x-2.5 gap-y-1" style={{ color: "var(--form-label)" }}>
        <span>{label}</span>
        <span className="seg" role="group" aria-label={`${label} mode`}>
          {MODES.map((mode) => (
            <button
              key={mode.value}
              type="button"
              aria-pressed={adjustment.type === mode.value}
              onClick={() => onChange({ type: mode.value, value: "0" })}
            >
              {mode.label}
            </button>
          ))}
        </span>
      </dt>
      <dd className="w-[6.25rem]">
        {adjustment.type === "percent" ? (
          <div className="relative">
            <input
              inputMode="decimal"
              aria-label={`${label} percentage`}
              className="input h-[2rem] pl-2.5 pr-6 text-right tabular-nums"
              placeholder="0"
              value={adjustment.value === "0" ? "" : adjustment.value}
              onChange={(e) => onChange({ type: "percent", value: e.target.value })}
            />
            <span
              className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px]"
              style={{ color: "var(--form-placeholder)" }}
            >
              %
            </span>
          </div>
        ) : adjustment.type === "flat" ? (
          <MoneyField
            label={`${label} amount`}
            minor={Number(adjustment.value) || 0}
            currency={currency}
            onChange={(m) => onChange({ type: "flat", value: String(m) })}
            compact
          />
        ) : (
          <span
            className="block text-right font-semibold tabular-nums"
            style={{ color: "var(--form-placeholder)" }}
          >
            {formatAmount(amountMinor, currency)}
          </span>
        )}
      </dd>
    </div>
  );
}

function TotalRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between py-1.5">
      <dt style={{ color: "var(--form-label)" }}>{label}</dt>
      <dd className="font-semibold tabular-nums">{value}</dd>
    </div>
  );
}
