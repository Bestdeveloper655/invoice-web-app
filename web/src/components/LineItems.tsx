"use client";

import { formatAmount, lineAmount } from "@/lib/invoice/money";
import type { LineItem } from "@/lib/invoice/types";
import { MoneyInput } from "./MoneyInput";

export function LineItems({
  items,
  currency,
  onUpdate,
  onAdd,
  onRemove,
  onMove,
}: {
  items: LineItem[];
  currency: string;
  onUpdate: (id: string, patch: Partial<LineItem>) => void;
  onAdd: () => void;
  onRemove: (id: string) => void;
  onMove: (id: string, direction: -1 | 1) => void;
}) {
  return (
    <div>
      {/* Column headers only make sense once the fields line up, so they're
          hidden on mobile where each row stacks into a card. */}
      <div className="mb-2 hidden gap-2 px-1 text-xs font-medium uppercase tracking-wide text-slate-500 sm:grid sm:grid-cols-[1fr_5rem_7rem_7rem_auto]">
        <span>Description</span>
        <span className="text-right">Qty</span>
        <span className="text-right">Rate</span>
        <span className="text-right">Amount</span>
        <span className="w-16" />
      </div>

      <div className="space-y-3 sm:space-y-2">
        {items.map((item, index) => (
          <div
            key={item.id}
            className="grid gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-[1fr_5rem_7rem_7rem_auto] sm:items-center sm:rounded-none sm:border-0 sm:p-0"
          >
            <input
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
              placeholder="Description"
              value={item.description}
              onChange={(e) => onUpdate(item.id, { description: e.target.value })}
            />

            <input
              inputMode="decimal"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900 sm:text-right"
              placeholder="Qty"
              value={item.quantity}
              onChange={(e) => onUpdate(item.id, { quantity: e.target.value })}
            />

            <MoneyInput
              minor={item.rate_minor}
              currency={currency}
              align="right"
              onChange={(rate_minor) => onUpdate(item.id, { rate_minor })}
            />

            <div className="px-3 py-2 text-sm tabular-nums text-slate-900 sm:text-right">
              <span className="text-slate-500 sm:hidden">Amount: </span>
              {formatAmount(lineAmount(item.quantity, item.rate_minor), currency)}
            </div>

            <div className="flex justify-end gap-1">
              <IconButton
                label="Move up"
                disabled={index === 0}
                onClick={() => onMove(item.id, -1)}
              >
                ↑
              </IconButton>
              <IconButton
                label="Move down"
                disabled={index === items.length - 1}
                onClick={() => onMove(item.id, 1)}
              >
                ↓
              </IconButton>
              <IconButton label="Remove row" onClick={() => onRemove(item.id)}>
                ×
              </IconButton>
            </div>
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={onAdd}
        className="mt-3 rounded-md border border-dashed border-slate-300 px-3 py-2 text-sm font-medium text-slate-600 transition hover:border-slate-400 hover:text-slate-900"
      >
        + Add line item
      </button>
    </div>
  );
}

function IconButton({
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
      className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-500 transition hover:border-slate-400 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:border-slate-200 disabled:hover:text-slate-500"
    >
      {children}
    </button>
  );
}
