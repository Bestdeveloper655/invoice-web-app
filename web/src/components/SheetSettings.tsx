"use client";

import Link from "next/link";
import { useId, type ReactNode } from "react";

import { Icon } from "@/components/Icon";
import { CURRENCIES } from "@/lib/invoice/currencies";
import { KINDS, LANGUAGES } from "@/lib/invoice/documents";
import { DEFAULT_STYLE, FONTS, TEMPLATES, type Style } from "@/lib/invoice/style";
import {
  DOCUMENT_TYPES,
  type DocumentType,
  type Invoice,
  type PageSize,
} from "@/lib/invoice/types";

/** What applies to the document as a whole rather than to one line of it. */
export function SheetSettings({
  invoice,
  typeLocked,
  onType,
  onCurrency,
  onLanguage,
  pageSize,
  onPageSize,
  style,
  canStyle,
  onStyle,
}: {
  invoice: Invoice;
  /** A saved document keeps its type. Converting it makes a new one. */
  typeLocked: boolean;
  onType: (type: DocumentType) => void;
  onCurrency: (currency: string) => void;
  onLanguage: (language: string) => void;
  pageSize: PageSize;
  onPageSize: (size: PageSize) => void;
  style: Style;
  /** Pro. The server ignores a custom style from anyone else. */
  canStyle: boolean;
  onStyle: (style: Style) => void;
}) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-1">
        <Field label="Document type">
          {(id) => (
            <select
              id={id}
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
          )}
        </Field>
        <Field label="Currency">
          {(id) => (
            <select
              id={id}
              className="input"
              value={invoice.currency}
              onChange={(e) => onCurrency(e.target.value)}
            >
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.name}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>

      <details className="group border-t border-border pt-3">
        <summary className="flex cursor-pointer list-none items-center justify-between py-1 text-[13.5px] font-medium text-text-muted hover:text-text [&::-webkit-details-marker]:hidden">
          More options
          <Icon name="chevron" className="h-4 w-4 transition group-open:rotate-180" />
        </summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
          <Field label="Printed language">
            {(id) => (
              <select
                id={id}
                className="input"
                title="Changes the printed headings. What you type stays as it is."
                value={invoice.language}
                onChange={(e) => onLanguage(e.target.value)}
              >
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Paper size">
            {(id) => (
              <select
                id={id}
                className="input"
                value={pageSize}
                onChange={(e) => onPageSize(e.target.value as PageSize)}
              >
                <option value="A4">A4</option>
                <option value="Letter">US Letter</option>
              </select>
            )}
          </Field>

          {canStyle ? (
            <>
              <Field label="Template">
                {(id) => (
                  <select
                    id={id}
                    className="input"
                    value={style.template}
                    onChange={(e) =>
                      onStyle({ ...style, template: e.target.value as Style["template"] })
                    }
                  >
                    {TEMPLATES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <Field label="Font">
                {(id) => (
                  <select
                    id={id}
                    className="input"
                    value={style.font}
                    onChange={(e) =>
                      onStyle({ ...style, font: e.target.value as Style["font"] })
                    }
                  >
                    {FONTS.map((f) => (
                      <option key={f.value} value={f.value}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <Field label="Colour">
                {(id) => (
                  <div className="flex items-center gap-3">
                    <input
                      id={id}
                      type="color"
                      value={style.accent}
                      onChange={(e) => onStyle({ ...style, accent: e.target.value })}
                      className="input w-16 cursor-pointer p-1"
                    />
                    {style.accent !== DEFAULT_STYLE.accent && (
                      <button
                        type="button"
                        onClick={() => onStyle({ ...style, accent: DEFAULT_STYLE.accent })}
                        className="text-btn text-[12.5px]"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                )}
              </Field>
            </>
          ) : (
            <p className="text-[12.5px] leading-relaxed text-text-faint">
              Templates, fonts and colours come with{" "}
              <Link href="/pricing" className="underline underline-offset-2 hover:text-text">
                Pro
              </Link>
              .
            </p>
          )}
        </div>
      </details>
    </div>
  );
}

function Field({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="input-label">
        {label}
      </label>
      {children(id)}
    </div>
  );
}
