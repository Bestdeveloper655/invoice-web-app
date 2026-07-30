"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";

import { formatAmount, toMajorString, toMinor } from "@/lib/invoice/money";

/**
 * Inline document fields.
 *
 * Every one of these renders as plain text when `editable` is false, so the
 * preview and the edit view are literally the same layout — they cannot drift
 * apart the way a separate form-and-preview pair does.
 */

type Align = "left" | "right";

function textClass(align: Align, extra?: string) {
  return ["inline-field", align === "right" ? "text-right" : "", extra ?? ""]
    .filter(Boolean)
    .join(" ");
}

export function InlineText({
  value,
  onChange,
  placeholder,
  editable,
  align = "left",
  className = "",
  style,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  editable: boolean;
  align?: Align;
  className?: string;
  style?: CSSProperties;
}) {
  if (!editable) {
    return (
      <span className={className} style={style}>
        {value || " "}
      </span>
    );
  }
  return (
    <input
      className={textClass(align, className)}
      style={style}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/** Auto-growing multi-line field, for addresses, notes, and terms. */
export function InlineTextArea({
  value,
  onChange,
  placeholder,
  editable,
  className = "",
  minRows = 1,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  editable: boolean;
  className?: string;
  minRows?: number;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  // Height follows content, so the sheet looks like a document rather than a
  // grid of fixed boxes.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value, editable]);

  if (!editable) {
    return (
      <p className={`whitespace-pre-line ${className}`}>{value || " "}</p>
    );
  }
  return (
    <textarea
      ref={ref}
      rows={minRows}
      className={`inline-field resize-none overflow-hidden ${className}`}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/**
 * Money field: shows major units, stores minor units.
 *
 * Keeps a local draft while focused so a half-typed "12." survives the round
 * trip through the integer representation.
 */
export function InlineMoney({
  minor,
  currency,
  onChange,
  editable,
  className = "",
  placeholder = "0",
}: {
  minor: number;
  currency: string;
  onChange: (minor: number) => void;
  editable: boolean;
  className?: string;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  useEffect(() => setDraft(null), [currency]);

  // Display uses the grouped format so it matches the PDF ("5,000.00").
  // Editing uses the plain form, because commas fight with typing.
  if (!editable) {
    return <span className={className}>{formatAmount(minor, currency)}</span>;
  }

  const shown = draft ?? (minor === 0 ? "" : toMajorString(minor, currency));

  return (
    <input
      inputMode="decimal"
      className={textClass("right", `tabular-nums ${className}`)}
      value={shown}
      placeholder={placeholder}
      onChange={(e) => {
        setDraft(e.target.value);
        onChange(toMinor(e.target.value, currency));
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

export function InlineDate({
  value,
  onChange,
  editable,
  className = "",
}: {
  value: string | null;
  onChange: (v: string | null) => void;
  editable: boolean;
  className?: string;
}) {
  if (!editable) {
    return <span className={className}>{value || " "}</span>;
  }
  return (
    <input
      type="date"
      className={textClass("right", className)}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value || null)}
    />
  );
}
