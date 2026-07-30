"use client";

import { useRef } from "react";

import { CURRENCIES } from "@/lib/invoice/currencies";
import { formatAmount, lineAmount, toMajorString, toMinor } from "@/lib/invoice/money";
import type { Adjustment, Invoice, LineItem, Party, Totals } from "@/lib/invoice/types";
import type { SaveState } from "@/lib/useInvoice";

const MAX_LOGO_BYTES = 2 * 1024 * 1024;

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
  saveState,
  onUpdate,
  onUpdateItem,
  onAddItem,
  onRemoveItem,
  onMoveItem,
}: {
  invoice: Invoice;
  totals: Totals;
  saveState: SaveState;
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
    <div className="form-card p-5 sm:p-9">
      <div className="mb-5 flex items-center justify-between">
        <b className="text-[14.5px]">Your invoice</b>
        <span className="saved-tick" aria-live="polite">
          {saveState === "saving" ? "Saving…" : saveState === "saved" ? "Saved" : ""}
        </span>
      </div>

      <header className="mb-7 flex flex-col gap-6 sm:flex-row sm:justify-between">
        <LogoField
          value={invoice.logo_data_uri}
          onChange={(logo_data_uri) => onUpdate({ logo_data_uri })}
        />

        <div className="w-full sm:w-[280px]">
          <div className="display text-right text-[32px] font-extrabold tracking-[0.04em]">
            INVOICE
          </div>
          <div className="mt-3.5">
            <MetaRow label="#" htmlFor="invoice-number">
              <input
                id="invoice-number"
                className="input"
                value={invoice.number}
                placeholder="INV-0001"
                onChange={(e) => onUpdate({ number: e.target.value })}
              />
            </MetaRow>
          </div>
        </div>
      </header>

      <div className="grid gap-7 lg:grid-cols-[1.15fr_0.85fr]">
        <div>
          <PartyFields
            label="Who is this from?"
            idPrefix="sender"
            party={invoice.sender}
            onChange={patchParty("sender")}
          />
          <div className="mt-5">
            <PartyFields
              label="Bill to"
              idPrefix="client"
              party={invoice.client}
              onChange={patchParty("client")}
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
          <MetaRow label="Due date" htmlFor="due-date">
            <input
              id="due-date"
              type="date"
              className="input"
              value={invoice.due_date ?? ""}
              onChange={(e) => onUpdate({ due_date: e.target.value || null })}
            />
          </MetaRow>
          <MetaRow label="Currency" htmlFor="currency">
            <select
              id="currency"
              className="input"
              value={currency}
              onChange={(e) => onUpdate({ currency: e.target.value })}
            >
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.name}
                </option>
              ))}
            </select>
          </MetaRow>
        </div>
      </div>

      <section className="mt-6">
        <div className="items-wrap">
          <div className="items-head grid grid-cols-[1fr_3.5rem_5rem_5rem] gap-2.5 px-3.5 py-2.5 text-[12px] font-semibold sm:grid-cols-[1fr_5rem_6.875rem_6.875rem]">
            <span>Item</span>
            <span className="text-right">Qty</span>
            <span className="text-right">Rate</span>
            <span className="text-right">Amount</span>
          </div>

          {invoice.items.map((item, index) => (
            <div
              key={item.id}
              className="group grid grid-cols-[1fr_3.5rem_5rem_5rem] items-center gap-2.5 px-3.5 py-2.5 sm:grid-cols-[1fr_5rem_6.875rem_6.875rem]"
              style={{ borderTop: "1px solid var(--form-panel-border)" }}
            >
              <input
                className="input"
                placeholder="Description of item or service"
                value={item.description}
                onChange={(e) => onUpdateItem(item.id, { description: e.target.value })}
              />
              <input
                inputMode="decimal"
                aria-label="Quantity"
                className="input text-right tabular-nums"
                value={item.quantity}
                onChange={(e) => onUpdateItem(item.id, { quantity: e.target.value })}
              />
              <MoneyField
                label="Rate"
                minor={item.rate_minor}
                currency={currency}
                onChange={(rate_minor) => onUpdateItem(item.id, { rate_minor })}
              />
              <div className="flex items-center justify-end gap-1.5">
                <span className="text-[13.5px] tabular-nums">
                  {money(lineAmount(item.quantity, item.rate_minor))}
                </span>
                <div className="flex flex-col opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100">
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
                </div>
                <RowButton
                  label="Remove line"
                  onClick={() => onRemoveItem(item.id)}
                  className="opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100"
                >
                  ×
                </RowButton>
              </div>
            </div>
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

      <div className="mt-6 grid gap-7 lg:grid-cols-[1.15fr_0.85fr]">
        <div>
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
        </div>

        <dl className="totals-card px-4 py-4 text-[13.5px]">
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

          <div
            className="mt-2 flex items-center justify-between pt-3 text-[15px] font-bold"
            style={{ borderTop: "1px solid var(--form-border)" }}
          >
            <dt>Total</dt>
            <dd className="tabular-nums">
              {currency} {money(totals.total_minor)}
            </dd>
          </div>

          <div className="flex items-center justify-between pt-2 text-[15px] font-bold">
            <dt>Balance due</dt>
            <dd className="grand-total tabular-nums">
              {currency} {money(totals.balance_due_minor)}
            </dd>
          </div>
        </dl>
      </div>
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
  children: React.ReactNode;
}) {
  return (
    <div className="mb-2.5 grid grid-cols-[6.875rem_1fr] items-center gap-2.5">
      <label htmlFor={htmlFor} className="text-[12.5px]" style={{ color: "var(--form-label)" }}>
        {label}
      </label>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function PartyFields({
  label,
  idPrefix,
  party,
  onChange,
}: {
  label: string;
  idPrefix: string;
  party: Party;
  onChange: (patch: Partial<Party>) => void;
}) {
  return (
    <fieldset>
      <legend className="input-label">{label}</legend>
      <input
        className="input"
        aria-label={`${label} name`}
        placeholder="Name"
        value={party.name}
        onChange={(e) => onChange({ name: e.target.value })}
      />
      <div className="mt-2.5">
        <textarea
          className="input"
          aria-label={`${label} address`}
          placeholder="Address"
          value={party.address}
          onChange={(e) => onChange({ address: e.target.value })}
        />
      </div>
      <div className="mt-2.5 grid gap-2.5 sm:grid-cols-3">
        <input
          className="input"
          type="email"
          id={`${idPrefix}-email`}
          aria-label={`${label} email`}
          placeholder="Email"
          value={party.email}
          onChange={(e) => onChange({ email: e.target.value })}
        />
        <input
          className="input"
          aria-label={`${label} phone`}
          placeholder="Phone"
          value={party.phone}
          onChange={(e) => onChange({ phone: e.target.value })}
        />
        <input
          className="input"
          aria-label={`${label} tax number`}
          placeholder="Tax / NTN"
          value={party.tax_number}
          onChange={(e) => onChange({ tax_number: e.target.value })}
        />
      </div>
    </fieldset>
  );
}

/** Shows major units, stores minor units. */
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
  return (
    <input
      inputMode="decimal"
      aria-label={label}
      className={`input text-right tabular-nums ${compact ? "h-[2rem] px-2.5" : ""}`}
      placeholder="0"
      value={minor === 0 ? "" : toMajorString(minor, currency)}
      onChange={(e) => onChange(toMinor(e.target.value, currency))}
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
      <dt className="flex items-center" style={{ color: "var(--form-label)" }}>
        <span>{label}</span>
        <span className="seg ml-2.5" role="group" aria-label={`${label} mode`}>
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

function RowButton({
  children,
  label,
  onClick,
  disabled,
  className = "",
}: {
  children: React.ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={`h-4 text-[10px] leading-none transition disabled:opacity-25 ${className}`}
      style={{ color: "var(--form-label)" }}
    >
      {children}
    </button>
  );
}

function LogoField({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (v: string | null) => void;
}) {
  const input = useRef<HTMLInputElement>(null);

  return (
    <div>
      {value ? (
        <div className="group relative inline-block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={value}
            alt="Invoice logo"
            className="h-[86px] w-[180px] rounded-[10px] object-contain p-2"
            style={{ border: "1px solid var(--form-border)" }}
          />
          <button
            type="button"
            onClick={() => {
              onChange(null);
              if (input.current) input.current.value = "";
            }}
            aria-label="Remove logo"
            className="absolute -right-2 -top-2 grid h-5 w-5 place-items-center rounded-full text-[11px]"
            style={{ background: "var(--form-focus)", color: "#fff" }}
          >
            ×
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="dashed-btn h-[86px] w-[180px] text-[13px]"
        >
          + Add your logo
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
