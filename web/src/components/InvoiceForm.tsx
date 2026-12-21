"use client";

import { useState, type ReactNode } from "react";

import { Icon } from "@/components/Icon";
import { LogoField, PartyFields } from "@/components/SenderFields";
import { currencySymbol, withSymbol } from "@/lib/invoice/currencies";
import { dueFromTerms } from "@/lib/invoice/defaults";
import { KINDS, labels, paymentHost } from "@/lib/invoice/documents";
import { formatAmount, lineAmount, toMajorString, toMinor } from "@/lib/invoice/money";
import type { Adjustment, Invoice, LineItem, Party, Totals } from "@/lib/invoice/types";
import type { LocalState } from "@/lib/useInvoice";

/**
 * The invoice, as a sheet of paper you type on.
 *
 * It is arranged like the document it makes, so there is nothing to learn. What
 * applies to the document as a whole, such as currency, is in the settings
 * beside it. The exact PDF is one click away, under Preview.
 */
export function InvoiceForm({
  invoice,
  totals,
  localState,
  billToExtra,
  onImprove,
  onUpdate,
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
  onUpdate: (patch: Partial<Invoice>) => void;
  onUpdateItem: (id: string, patch: Partial<LineItem>) => void;
  onAddItem: () => void;
  onRemoveItem: (id: string) => void;
  onMoveItem: (id: string, direction: -1 | 1) => void;
}) {
  const { currency } = invoice;
  const money = (minor: number) => withSymbol(formatAmount(minor, currency), currency);
  const kind = KINDS[invoice.type];
  const words = labels("en", invoice.type);
  const isInvoice = invoice.type === "invoice";
  const badLink = invoice.payment_url.trim() !== "" && !paymentHost(invoice.payment_url);

  const [shippingOpened, setShippingOpened] = useState(false);
  const showShipping = shippingOpened || invoice.shipping_minor !== 0;
  const [linkOpened, setLinkOpened] = useState(false);
  const showLink = linkOpened || invoice.payment_url !== "";
  const showDiscount = invoice.discount.type !== "none";

  /** "Net 30" says when payment is due, so there's no need to work it out. */
  const patchDates = (patch: Pick<Invoice, "payment_terms"> | Pick<Invoice, "issue_date">) => {
    const next = { ...invoice, ...patch };
    const due = isInvoice && dueFromTerms(next.payment_terms, next.issue_date);
    onUpdate(due ? { ...patch, due_date: due } : patch);
  };

  const patchParty = (key: "sender" | "client") => (patch: Partial<Party>) =>
    onUpdate({ [key]: { ...invoice[key], ...patch } } as Partial<Invoice>);

  return (
    <div className="paper px-4 py-5 sm:px-9 sm:py-9">
      <header className="mb-7 flex flex-col gap-6 sm:flex-row sm:justify-between">
        <LogoField
          value={invoice.logo_data_uri}
          onChange={(logo_data_uri) => onUpdate({ logo_data_uri })}
        />

        <div className="sm:whitespace-nowrap sm:text-right">
          <div className="text-[34px] font-bold uppercase leading-none tracking-[-0.01em] sm:text-[42px]">
            {kind.label}
          </div>
          <div className="relative mt-4 sm:ml-auto sm:w-[11rem]">
            <span className="affix left-3" aria-hidden>
              #
            </span>
            <input
              id="invoice-number"
              aria-label={`${kind.label} number`}
              className="input pl-7 text-right"
              value={invoice.number}
              placeholder={kind.firstNumber}
              onChange={(e) => onUpdate({ number: e.target.value })}
            />
          </div>
          <p className="saved-tick mt-1.5 h-4" aria-live="polite">
            {localState === "saving"
              ? "Saving…"
              : localState === "saved"
                ? "Saved in this browser"
                : ""}
          </p>
        </div>
      </header>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="min-w-0 space-y-5">
          <div className="sm:max-w-[24rem]">
            <PartyFields
              label="From"
              hint="Who is this from?"
              idPrefix="sender"
              party={invoice.sender}
              onChange={patchParty("sender")}
            />
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-5 sm:grid-cols-2">
            <PartyFields
              label={words.party}
              hint="Who is this to?"
              idPrefix="client"
              party={invoice.client}
              onChange={patchParty("client")}
              extra={billToExtra}
            />
            <div className="min-w-0">
              <label className="input-label" htmlFor="ship-to">
                Ship to
              </label>
              <textarea
                id="ship-to"
                className="input block min-h-[6.6rem]"
                placeholder="(optional)"
                maxLength={1000}
                value={invoice.ship_to}
                onChange={(e) => onUpdate({ ship_to: e.target.value })}
              />
            </div>
          </div>
        </div>

        <div className="sm:max-w-[24rem]">
          <MetaRow label="Date" htmlFor="issue-date">
            <input
              id="issue-date"
              type="date"
              className="input"
              value={invoice.issue_date ?? ""}
              onChange={(e) => patchDates({ issue_date: e.target.value || null })}
            />
          </MetaRow>
          <MetaRow label="Payment terms" htmlFor="payment-terms">
            <input
              id="payment-terms"
              className="input"
              list="payment-terms-list"
              placeholder="e.g. Net 30"
              value={invoice.payment_terms}
              onChange={(e) => patchDates({ payment_terms: e.target.value })}
            />
            <datalist id="payment-terms-list">
              {["Due on receipt", "Net 7", "Net 15", "Net 30", "Net 60"].map((terms) => (
                <option key={terms} value={terms} />
              ))}
            </datalist>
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
          <MetaRow label="PO number" htmlFor="po-number">
            <input
              id="po-number"
              className="input"
              maxLength={80}
              value={invoice.po_number}
              onChange={(e) => onUpdate({ po_number: e.target.value })}
            />
          </MetaRow>
        </div>
      </div>

      <section className="mt-8">
        <div className={`items-head hidden py-2 text-[14.5px] font-semibold ${rowGrid(invoice.items.length)}`}>
          <span className="pl-3">Item</span>
          <span className="pl-3">Quantity</span>
          <span className="pl-3">Rate</span>
          <span className="pr-3 text-right">Amount</span>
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

        <button
          type="button"
          onClick={onAddItem}
          className="btn mt-1.5 w-full bg-surface-2 font-medium text-text-muted hover:text-text"
        >
          <Icon name="plus" />
          Line item
        </button>
      </section>

      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-6 lg:grid-cols-2">
        <div className="min-w-0">
          <label className="input-label" htmlFor="notes">
            Notes
          </label>
          <textarea
            id="notes"
            className="input"
            placeholder="Anything else your client should know"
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
          {isInvoice && !showLink && (
            <button type="button" className="text-btn mt-3" onClick={() => setLinkOpened(true)}>
              <Icon name="plus" className="h-3.5 w-3.5" />
              Payment link
            </button>
          )}
          {isInvoice && showLink && (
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
                onFocus={() => setLinkOpened(true)}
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

        <dl className="min-w-0 text-[15px]">
          <TotalRow label="Subtotal">{money(totals.subtotal_minor)}</TotalRow>

          {showDiscount && (
            <AdjustmentField
              label="Discount"
              adjustment={invoice.discount}
              currency={currency}
              onChange={(discount) => onUpdate({ discount })}
              onRemove={() => onUpdate({ discount: { type: "none", value: "0" } })}
            />
          )}
          <AdjustmentField
            label="Tax"
            adjustment={invoice.tax}
            currency={currency}
            onChange={(tax) => onUpdate({ tax })}
          />
          {showShipping && (
            <TotalRow
              label="Shipping"
              field
              onRemove={() => {
                setShippingOpened(false);
                onUpdate({ shipping_minor: 0 });
              }}
            >
              <MoneyField
                label="Shipping"
                minor={invoice.shipping_minor}
                currency={currency}
                onChange={(shipping_minor) => {
                  // Clearing the amount to type another must not close the row.
                  setShippingOpened(true);
                  onUpdate({ shipping_minor });
                }}
              />
            </TotalRow>
          )}

          {(!showDiscount || !showShipping) && (
            <div className="flex gap-5 py-1.5">
              {!showDiscount && (
                <button
                  type="button"
                  className="text-btn"
                  onClick={() => onUpdate({ discount: { type: "percent", value: "0" } })}
                >
                  <Icon name="plus" className="h-3.5 w-3.5" />
                  Discount
                </button>
              )}
              {!showShipping && (
                <button
                  type="button"
                  className="text-btn"
                  onClick={() => setShippingOpened(true)}
                >
                  <Icon name="plus" className="h-3.5 w-3.5" />
                  Shipping
                </button>
              )}
            </div>
          )}

          <div
            className="mt-2 pt-2 font-bold"
            style={{ borderTop: "1px solid var(--form-border)" }}
          >
            <TotalRow label="Total" strong>
              {money(totals.total_minor)}
            </TotalRow>
          </div>

          {isInvoice && (
            <>
              <TotalRow label="Amount paid" field>
                <MoneyField
                  label="Amount paid"
                  minor={invoice.amount_paid_minor}
                  currency={currency}
                  onChange={(amount_paid_minor) => onUpdate({ amount_paid_minor })}
                />
              </TotalRow>
              <div
                className="mt-2 pt-2 text-[18px] font-bold"
                style={{ borderTop: "1px solid var(--form-border)" }}
              >
                <TotalRow label="Balance due" strong>
                  {money(totals.balance_due_minor)}
                </TotalRow>
              </div>
            </>
          )}
        </dl>
      </div>
    </div>
  );
}

/** Shared by the header and the rows so their columns line up. */
const rowGrid = (count: number) =>
  count > 1
    ? "sm:grid sm:grid-cols-[minmax(0,1fr)_5.5rem_8rem_7rem_6rem] sm:gap-2"
    : "sm:grid sm:grid-cols-[minmax(0,1fr)_5.5rem_8rem_8rem] sm:gap-2";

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
    <div className={`grid grid-cols-[5rem_1fr_1fr] items-end gap-2 py-2 sm:items-center sm:py-1 ${rowGrid(count)}`}>
      <div className="relative col-span-3 min-w-0 sm:col-span-1">
        <input
          className={`input ${onImprove ? "pr-[5.75rem]" : ""}`}
          aria-label={`Description, ${line}`}
          placeholder="Description of item or service"
          value={item.description}
          disabled={improving}
          onChange={(e) => onUpdate({ description: e.target.value })}
        />
        {onImprove && (
          <button
            type="button"
            onClick={improve}
            disabled={improving || !item.description.trim() || item.description.length > 500}
            aria-label={`Improve the description on ${line} with AI`}
            title="Rewrite this with AI"
            className="text-btn absolute right-2 top-1/2 -translate-y-1/2 px-1 text-[12px]"
          >
            {improving ? "Working…" : "Improve"}
          </button>
        )}
      </div>
      <Cell label="Quantity">
        <input
          inputMode="decimal"
          aria-label="Quantity"
          className="input tabular-nums"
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
        <span className="block truncate pr-3 text-right text-[15px] leading-[2.5rem] tabular-nums">
          {withSymbol(formatAmount(lineAmount(item.quantity, item.rate_minor), currency), currency)}
        </span>
      </Cell>

      {/* One line has nowhere to move to, and is cleared by typing over it. */}
      {count > 1 && (
        <div className="col-span-3 flex justify-end sm:col-span-1">
          <button
            type="button"
            onClick={() => onMove(-1)}
            disabled={index === 0}
            aria-label={`Move ${line} up`}
            className="row-btn"
          >
            <Icon name="up" />
          </button>
          <button
            type="button"
            onClick={() => onMove(1)}
            disabled={index === count - 1}
            aria-label={`Move ${line} down`}
            className="row-btn"
          >
            <Icon name="down" />
          </button>
          <button
            type="button"
            onClick={onRemove}
            aria-label={`Remove ${line}`}
            className="row-btn"
          >
            <Icon name="close" />
          </button>
        </div>
      )}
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
    <div className="mb-1.5 grid grid-cols-[7.5rem_minmax(0,1fr)] items-center gap-2.5">
      <label htmlFor={htmlFor} className="text-[14.5px]" style={{ color: "var(--form-label)" }}>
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
}: {
  label: string;
  minor: number;
  currency: string;
  onChange: (minor: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  const symbol = currencySymbol(currency);

  return (
    <div className="relative">
      <span className="affix left-3" aria-hidden>
        {symbol}
      </span>
      <input
        inputMode="decimal"
        aria-label={label}
        className="input text-right tabular-nums"
        style={{ paddingLeft: `${symbol.length * 0.6 + 1.1}rem` }}
        placeholder="0"
        value={draft ?? (minor === 0 ? "" : toMajorString(minor, currency))}
        onChange={(e) => {
          setDraft(e.target.value);
          onChange(toMinor(e.target.value, currency));
        }}
        onBlur={() => setDraft(null)}
      />
    </div>
  );
}

/** Tax or discount: a percentage or an amount, with a button to switch. */
function AdjustmentField({
  label,
  adjustment,
  currency,
  onChange,
  onRemove,
}: {
  label: string;
  adjustment: Adjustment;
  currency: string;
  onChange: (a: Adjustment) => void;
  onRemove?: () => void;
}) {
  const flat = adjustment.type === "flat";
  return (
    <TotalRow label={label} field onRemove={onRemove}>
      <div className="flex">
        <div className="min-w-0 flex-1 [&_.input]:rounded-r-none">
          {flat ? (
            <MoneyField
              label={`${label} amount`}
              minor={Number(adjustment.value) || 0}
              currency={currency}
              onChange={(m) => onChange({ type: "flat", value: String(m) })}
            />
          ) : (
            <div className="relative">
              <input
                inputMode="decimal"
                aria-label={`${label} percentage`}
                className="input pr-8 text-right tabular-nums"
                placeholder="0"
                value={adjustment.value === "0" ? "" : adjustment.value}
                onChange={(e) => onChange({ type: "percent", value: e.target.value })}
              />
              <span className="affix right-3" aria-hidden>
                %
              </span>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => onChange({ type: flat ? "percent" : "flat", value: "0" })}
          aria-label={`${label}: use ${flat ? "a percentage" : "an amount"} instead`}
          title={flat ? "Use a percentage" : "Use an amount"}
          className="btn btn-ghost -ml-px w-10 shrink-0 rounded-l-none border-(--form-border) px-0"
        >
          <Icon name="swap" />
        </button>
      </div>
    </TotalRow>
  );
}

function TotalRow({
  label,
  strong = false,
  field = false,
  onRemove,
  children,
}: {
  label: string;
  strong?: boolean;
  /** Holds something to type in, rather than a figure to read. */
  field?: boolean;
  onRemove?: () => void;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-[2.75rem] items-center justify-between gap-3">
      <dt style={{ color: strong ? "var(--form-text)" : "var(--form-label)" }}>
        {label}
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            aria-label={`Remove ${label.toLowerCase()}`}
            className="row-btn ml-1"
          >
            <Icon name="close" className="h-3.5 w-3.5" />
          </button>
        )}
      </dt>
      <dd className={field ? "w-[11.5rem]" : "tabular-nums"}>
        {children}
      </dd>
    </div>
  );
}
