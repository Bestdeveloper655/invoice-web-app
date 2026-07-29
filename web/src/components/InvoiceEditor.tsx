"use client";

import { CURRENCIES } from "@/lib/invoice/currencies";
import type { Invoice, LineItem, Party } from "@/lib/invoice/types";
import { AdjustmentRow } from "./AdjustmentRow";
import { Section, SelectField, TextArea, TextField } from "./Field";
import { LineItems } from "./LineItems";
import { LogoUpload } from "./LogoUpload";
import { MoneyInput } from "./MoneyInput";

const CURRENCY_OPTIONS = CURRENCIES.map((c) => ({
  value: c.code,
  label: `${c.code} — ${c.name}`,
}));

export function InvoiceEditor({
  invoice,
  onUpdate,
  onUpdateItem,
  onAddItem,
  onRemoveItem,
  onMoveItem,
}: {
  invoice: Invoice;
  onUpdate: (patch: Partial<Invoice>) => void;
  onUpdateItem: (id: string, patch: Partial<LineItem>) => void;
  onAddItem: () => void;
  onRemoveItem: (id: string) => void;
  onMoveItem: (id: string, direction: -1 | 1) => void;
}) {
  const party = (key: "sender" | "client") => (patch: Partial<Party>) =>
    onUpdate({ [key]: { ...invoice[key], ...patch } } as Partial<Invoice>);

  return (
    <div className="space-y-4">
      <Section title="Invoice details">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Invoice number"
            value={invoice.number}
            onChange={(number) => onUpdate({ number })}
          />
          <SelectField
            label="Currency"
            value={invoice.currency}
            onChange={(currency) => onUpdate({ currency })}
            options={CURRENCY_OPTIONS}
          />
          <TextField
            label="Issue date"
            type="date"
            value={invoice.issue_date ?? ""}
            onChange={(v) => onUpdate({ issue_date: v || null })}
          />
          <TextField
            label="Due date"
            type="date"
            value={invoice.due_date ?? ""}
            onChange={(v) => onUpdate({ due_date: v || null })}
          />
          <div className="sm:col-span-2">
            <TextField
              label="Payment terms"
              placeholder="Net 15"
              value={invoice.payment_terms}
              onChange={(payment_terms) => onUpdate({ payment_terms })}
            />
          </div>
          <div className="sm:col-span-2">
            <LogoUpload
              value={invoice.logo_data_uri}
              onChange={(logo_data_uri) => onUpdate({ logo_data_uri })}
            />
          </div>
        </div>
      </Section>

      <div className="grid gap-4 sm:grid-cols-2">
        <PartyFields title="From" party={invoice.sender} onChange={party("sender")} />
        <PartyFields title="Bill to" party={invoice.client} onChange={party("client")} />
      </div>

      <Section title="Line items">
        <LineItems
          items={invoice.items}
          currency={invoice.currency}
          onUpdate={onUpdateItem}
          onAdd={onAddItem}
          onRemove={onRemoveItem}
          onMove={onMoveItem}
        />
      </Section>

      <Section title="Adjustments">
        <div className="space-y-3">
          <AdjustmentRow
            label="Discount"
            adjustment={invoice.discount}
            currency={invoice.currency}
            onChange={(discount) => onUpdate({ discount })}
          />
          <AdjustmentRow
            label="Tax"
            adjustment={invoice.tax}
            currency={invoice.currency}
            onChange={(tax) => onUpdate({ tax })}
          />
          <div className="grid gap-3 pt-1 sm:grid-cols-2">
            <MoneyInput
              label="Shipping"
              minor={invoice.shipping_minor}
              currency={invoice.currency}
              onChange={(shipping_minor) => onUpdate({ shipping_minor })}
            />
            <MoneyInput
              label="Amount paid"
              minor={invoice.amount_paid_minor}
              currency={invoice.currency}
              onChange={(amount_paid_minor) => onUpdate({ amount_paid_minor })}
            />
          </div>
          <p className="pt-1 text-xs text-slate-500">
            Discount applies to the subtotal; tax is then charged on the
            discounted amount.
          </p>
        </div>
      </Section>

      <Section title="Notes & terms">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextArea
            label="Notes"
            placeholder="Thank you for your business."
            value={invoice.notes}
            onChange={(notes) => onUpdate({ notes })}
          />
          <TextArea
            label="Terms"
            placeholder="Payment due within 15 days."
            value={invoice.terms}
            onChange={(terms) => onUpdate({ terms })}
          />
        </div>
      </Section>
    </div>
  );
}

function PartyFields({
  title,
  party,
  onChange,
}: {
  title: string;
  party: Party;
  onChange: (patch: Partial<Party>) => void;
}) {
  return (
    <Section title={title}>
      <div className="space-y-3">
        <TextField
          label="Name"
          value={party.name}
          onChange={(name) => onChange({ name })}
        />
        <TextArea
          label="Address"
          rows={2}
          value={party.address}
          onChange={(address) => onChange({ address })}
        />
        <TextField
          label="Email"
          type="email"
          value={party.email}
          onChange={(email) => onChange({ email })}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField
            label="Phone"
            value={party.phone}
            onChange={(phone) => onChange({ phone })}
          />
          <TextField
            label="Tax / NTN"
            value={party.tax_number}
            onChange={(tax_number) => onChange({ tax_number })}
          />
        </div>
      </div>
    </Section>
  );
}
