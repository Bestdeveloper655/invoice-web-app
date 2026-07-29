"use client";

import { toMajorString, toMinor } from "@/lib/invoice/money";
import type { Adjustment, AdjustmentType } from "@/lib/invoice/types";

const MODES: ReadonlyArray<{ value: AdjustmentType; label: string }> = [
  { value: "none", label: "Off" },
  { value: "percent", label: "%" },
  { value: "flat", label: "Amount" },
];

/**
 * Tax or discount: off, a percentage, or a flat amount.
 *
 * `value` is a percentage when the mode is `percent`, and minor units when it
 * is `flat` — the same field carries both, so switching modes resets it rather
 * than reinterpreting "17" as 17 cents.
 */
export function AdjustmentRow({
  label,
  adjustment,
  currency,
  onChange,
}: {
  label: string;
  adjustment: Adjustment;
  currency: string;
  onChange: (adjustment: Adjustment) => void;
}) {
  const isFlat = adjustment.type === "flat";
  const display = isFlat
    ? adjustment.value === "0"
      ? ""
      : toMajorString(Number(adjustment.value), currency)
    : adjustment.value === "0"
      ? ""
      : adjustment.value;

  return (
    <div className="flex items-center gap-2">
      <span className="w-20 shrink-0 text-sm text-slate-600">{label}</span>

      <div className="flex overflow-hidden rounded-md border border-slate-300">
        {MODES.map((mode) => (
          <button
            key={mode.value}
            type="button"
            onClick={() => onChange({ type: mode.value, value: "0" })}
            className={[
              "px-2.5 py-1.5 text-xs font-medium transition",
              adjustment.type === mode.value
                ? "bg-slate-900 text-white"
                : "bg-white text-slate-600 hover:bg-slate-50",
            ].join(" ")}
          >
            {mode.label}
          </button>
        ))}
      </div>

      <input
        inputMode="decimal"
        disabled={adjustment.type === "none"}
        placeholder="0"
        value={display}
        onChange={(e) => {
          const raw = e.target.value;
          onChange({
            type: adjustment.type,
            value: isFlat ? String(toMinor(raw, currency)) : raw,
          });
        }}
        className="w-24 rounded-md border border-slate-300 px-3 py-1.5 text-right text-sm tabular-nums focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400"
      />
    </div>
  );
}
