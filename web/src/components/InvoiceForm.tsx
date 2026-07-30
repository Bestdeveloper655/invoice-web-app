"use client";

import { useRef } from "react";

import { CURRENCIES } from "@/lib/invoice/currencies";
import { formatAmount, lineAmount, toMajorString, toMinor } from "@/lib/invoice/money";
import type { Adjustment, Invoice, LineItem, Party, Totals } from "@/lib/invoice/types";

const MAX_LOGO_BYTES = 2 * 1024 * 1024;

/**
 * The editing form.
 *
 * Kept deliberately separate from the preview: this is a form with visible,
 * boxed controls, while the preview stays a faithful rendering of the PDF.
 * Only the preview has to match the generated document — this side is free to
 * be laid out for typing speed instead.
 */
export function InvoiceForm({
  invoice,
  totals,
  onUpdate,
  onUpdateItem,
  onAddItem,
  onRemoveItem,
  onMoveItem,
}: {
  invoice: Invoice;
  totals: Totals;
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
    <div className="rounded-xl border border-border bg-surface p-5 sm:p-6">
      <header className="mb-7 flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
        <LogoField
          value={invoice.logo_data_uri}
          onChange={(logo_data_uri) => onUpdate({ logo_data_uri })}
        />

        <div className="w-full sm:max-w-[260px]">
          <h2 className="mb-3 text-right text-3xl font-bold tracking-tight">INVOICE</h2>
          <LabelledRow label="#" htmlFor="invoice-number">
            <input
              id="invoice-number"
              className="input text-right"
              value={invoice.number}
              placeholder="INV-0001"
              onChange={(e) => onUpdate({ number: e.target.value })}
            />
          </LabelledRow>
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,260px)]">
        <div className="space-y-5">
          <PartyFields
            label="Who is this from?"
            party={invoice.sender}
            onChange={patchParty("sender")}
          />
          <PartyFields
            label="Bill to"
            party={invoice.client}
            onChange={patchParty("client")}
          />
        </div>

        <div className="space-y-3">
          <LabelledRow label="Date" htmlFor="issue-date">
            <input
              id="issue-date"
              type="date"
              className="input"
              value={invoice.issue_date ?? ""}
              onChange={(e) => onUpdate({ issue_date: e.target.value || null })}
            />
          </LabelledRow>
          <LabelledRow label="Payment terms" htmlFor="payment-terms">
            <input
              id="payment-terms"
              className="input"
              placeholder="Net 15"
              value={invoice.payment_terms}
              onChange={(e) => onUpdate({ payment_terms: e.target.value })}
            />
          </LabelledRow>
          <LabelledRow label="Due date" htmlFor="due-date">
            <input
              id="due-date"
              type="date"
              className="input"
              value={invoice.due_date ?? ""}
              onChange={(e) => onUpdate({ due_date: e.target.value || null })}
            />
          </LabelledRow>
          <LabelledRow label="Currency" htmlFor="currency">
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
          </LabelledRow>
        </div>
      </div>

      <section className="mt-7">
        <div className="table-head grid grid-cols-[1fr_4.5rem_6rem] items-center gap-2 rounded-t-lg px-3 py-2.5 text-[12px] font-semibold sm:grid-cols-[1fr_4.5rem_7rem_6rem_1.75rem]">
          <span>Item</span>
          <span className="text-right">Qty</span>
          <span className="text-right">Rate</span>
          <span className="hidden text-right sm:block">Amount</span>
          <span className="hidden sm:block" />
        </div>

        <div className="rounded-b-lg border border-t-0 border-border">
          {invoice.items.map((item, index) => (
            <div
              key={item.id}
              className="group grid grid-cols-[1fr_4.5rem_6rem] items-center gap-2 border-b border-border p-2 last:border-b-0 sm:grid-cols-[1fr_4.5rem_7rem_6rem_1.75rem]"
            >
              <input
                className="input"
                placeholder="Description of item or service"
                value={item.description}
                onChange={(e) => onUpdateItem(item.id, { description: e.target.value })}
              />
              <input
                inputMode="decimal"
                className="input text-right tabular-nums"
                value={item.quantity}
                onChange={(e) => onUpdateItem(item.id, { quantity: e.target.value })}
              />
              <MoneyField
                minor={item.rate_minor}
                currency={currency}
                onChange={(rate_minor) => onUpdateItem(item.id, { rate_minor })}
              />
              <span className="col-span-3 text-right text-sm tabular-nums text-text-muted sm:col-span-1">
                <span className="sm:hidden">Amount: </span>
                {money(lineAmount(item.quantity, item.rate_minor))}
              </span>
              <div className="hidden flex-col sm:flex">
                <MiniButton
                  label="Move up"
                  disabled={index === 0}
                  onClick={() => onMoveItem(item.id, -1)}
                >
                  ↑
                </MiniButton>
                <MiniButton
                  label="Move down"
                  disabled={index === invoice.items.length - 1}
                  onClick={() => onMoveItem(item.id, 1)}
                >
                  ↓
                </MiniButton>
              </div>
              <button
                type="button"
                onClick={() => onRemoveItem(item.id)}
                aria-label="Remove line"
                className="col-start-3 justify-self-end text-xs text-text-faint hover:text-danger sm:hidden"
              >
                Remove
              </button>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={onAddItem}
          className="mt-2 w-full rounded-lg border border-dashed border-border-strong py-2 text-[13px] font-medium text-text-muted transition hover:border-accent hover:text-accent"
        >
          + Line item
        </button>
      </section>

      <div className="mt-7 grid gap-7 lg:grid-cols-2">
        <div className="space-y-4">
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
          </div>
          <div>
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

        <dl className="space-y-2.5 text-sm">
          <SummaryRow label="Subtotal" value={money(totals.subtotal_minor)} />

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

          <div className="flex items-center justify-between gap-3">
            <dt className="text-text-muted">Shipping</dt>
            <dd className="w-[7.5rem]">
              <MoneyField
                minor={invoice.shipping_minor}
                currency={currency}
                onChange={(shipping_minor) => onUpdate({ shipping_minor })}
              />
            </dd>
          </div>

          <div className="flex items-center justify-between border-t border-border pt-3 font-semibold">
            <dt>Total</dt>
            <dd className="tabular-nums">
              {currency} {money(totals.total_minor)}
            </dd>
          </div>

          <div className="flex items-center justify-between gap-3">
            <dt className="text-text-muted">Amount paid</dt>
            <dd className="w-[7.5rem]">
              <MoneyField
                minor={invoice.amount_paid_minor}
                currency={currency}
                onChange={(amount_paid_minor) => onUpdate({ amount_paid_minor })}
              />
            </dd>
          </div>

          <div className="flex items-center justify-between border-t-2 border-text pt-3 text-base font-bold">
            <dt>Balance due</dt>
            <dd className="tabular-nums">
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
 * `htmlFor` is not optional here: without it a screen reader reads these
 * selects and date inputs as unlabelled, and the visible text beside them means
 * nothing to it.
 */
function LabelledRow({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-3">
      <label
        htmlFor={htmlFor}
        className="w-[6.5rem] shrink-0 text-[13px] text-text-muted"
      >
        {label}
      </label>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

function PartyFields({
  label,
  party,
  onChange,
}: {
  label: string;
  party: Party;
  onChange: (patch: Partial<Party>) => void;
}) {
  return (
    <fieldset>
      <legend className="input-label">{label}</legend>
      <div className="space-y-2">
        <input
          className="input"
          placeholder="Name"
          value={party.name}
          onChange={(e) => onChange({ name: e.target.value })}
        />
        <textarea
          className="input min-h-[3.25rem]"
          placeholder="Address"
          value={party.address}
          onChange={(e) => onChange({ address: e.target.value })}
        />
        <div className="grid gap-2 sm:grid-cols-3">
          <input
            className="input"
            type="email"
            placeholder="Email"
            value={party.email}
            onChange={(e) => onChange({ email: e.target.value })}
          />
          <input
            className="input"
            placeholder="Phone"
            value={party.phone}
            onChange={(e) => onChange({ phone: e.target.value })}
          />
          <input
            className="input"
            placeholder="Tax / NTN"
            value={party.tax_number}
            onChange={(e) => onChange({ tax_number: e.target.value })}
          />
        </div>
      </div>
    </fieldset>
  );
}

/** Shows major units, stores minor units. See InlineMoney for the same trick. */
function MoneyField({
  minor,
  currency,
  onChange,
}: {
  minor: number;
  currency: string;
  onChange: (minor: number) => void;
}) {
  return (
    <input
      inputMode="decimal"
      className="input text-right tabular-nums"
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
    <div className="flex items-center justify-between gap-3">
      <dt className="flex items-center gap-2 text-text-muted">
        <span>{label}</span>
        <div className="flex overflow-hidden rounded-md border border-border-strong text-[11px]">
          {MODES.map((mode) => (
            <button
              key={mode.value}
              type="button"
              onClick={() => onChange({ type: mode.value, value: "0" })}
              className={
                adjustment.type === mode.value
                  ? "bg-accent px-1.5 py-0.5 font-medium text-accent-text"
                  : "px-1.5 py-0.5 text-text-muted hover:bg-surface-2"
              }
            >
              {mode.label}
            </button>
          ))}
        </div>
      </dt>
      <dd className="w-[7.5rem]">
        {adjustment.type === "percent" ? (
          <div className="relative">
            <input
              inputMode="decimal"
              className="input pr-7 text-right tabular-nums"
              placeholder="0"
              value={adjustment.value === "0" ? "" : adjustment.value}
              onChange={(e) => onChange({ type: "percent", value: e.target.value })}
            />
            <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-text-faint">
              %
            </span>
          </div>
        ) : adjustment.type === "flat" ? (
          <MoneyField
            minor={Number(adjustment.value) || 0}
            currency={currency}
            onChange={(m) => onChange({ type: "flat", value: String(m) })}
          />
        ) : (
          <span className="block py-2 text-right tabular-nums text-text-faint">
            {formatAmount(amountMinor, currency)}
          </span>
        )}
      </dd>
    </div>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <dt className="text-text-muted">{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}

function MiniButton({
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
      className="h-4 text-[10px] leading-none text-text-faint transition hover:text-text disabled:opacity-25"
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
            className="max-h-[86px] max-w-[180px] rounded-lg border border-border object-contain p-2"
          />
          <button
            type="button"
            onClick={() => {
              onChange(null);
              if (input.current) input.current.value = "";
            }}
            aria-label="Remove logo"
            className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full bg-text text-[11px] text-bg"
          >
            ×
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="flex h-[86px] w-[180px] items-center justify-center rounded-lg border border-dashed border-border-strong text-[13px] text-text-muted transition hover:border-accent hover:text-accent"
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
