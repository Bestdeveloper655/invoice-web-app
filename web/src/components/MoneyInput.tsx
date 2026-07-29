"use client";

import { useEffect, useState } from "react";

import { toMajorString, toMinor } from "@/lib/invoice/money";
import { Label } from "./Field";

/**
 * A money field that presents major units but stores minor units.
 *
 * It keeps its own draft string while focused so a half-typed value like "12."
 * isn't destroyed mid-keystroke by a round trip through the integer
 * representation. On blur the value is normalised.
 */
export function MoneyInput({
  label,
  minor,
  currency,
  onChange,
  align = "left",
}: {
  label?: string;
  minor: number;
  currency: string;
  onChange: (minor: number) => void;
  align?: "left" | "right";
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const display = draft ?? (minor === 0 ? "" : toMajorString(minor, currency));

  // If the currency changes (e.g. USD -> JPY), the stored minor units mean
  // something different, so re-derive what's on screen.
  useEffect(() => {
    setDraft(null);
  }, [currency]);

  return (
    <label className="block">
      {label && <Label>{label}</Label>}
      <input
        inputMode="decimal"
        className={[
          "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm",
          "text-slate-900 placeholder:text-slate-400 focus:border-slate-900",
          "focus:outline-none focus:ring-1 focus:ring-slate-900 tabular-nums",
          align === "right" ? "text-right" : "",
        ].join(" ")}
        value={display}
        placeholder="0"
        onChange={(e) => {
          const next = e.target.value;
          setDraft(next);
          onChange(toMinor(next, currency));
        }}
        onBlur={() => setDraft(null)}
      />
    </label>
  );
}
