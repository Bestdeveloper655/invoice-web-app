"use client";

import type { PageSize } from "@/lib/invoice/types";
import type { SaveState } from "@/lib/useInvoice";

/**
 * Everything that acts on the invoice, in one panel beside the sheet.
 *
 * This replaced the toolbar that used to sit under the hero — the actions were
 * duplicated between the two, and the strip cut across the gradient. On wide
 * screens the panel sticks alongside the document so Download stays reachable
 * while scrolling; on narrow ones it sits above the sheet, alongside the same
 * pair of buttons in the hero.
 */
export function SheetControls({
  pageSize,
  onPageSize,
  onClear,
  onPreview,
  onDownload,
  preview,
  downloading,
  disabled,
  saveState,
}: {
  pageSize: PageSize;
  onPageSize: (size: PageSize) => void;
  onClear: () => void;
  onPreview: () => void;
  onDownload: () => void;
  preview: boolean;
  downloading: boolean;
  disabled: boolean;
  saveState: SaveState;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface p-3.5 lg:p-4">
      <div className="mb-3 flex items-baseline justify-between">
        <span className="text-[13px] font-medium text-text">Your invoice</span>
        <span className="text-[11.5px] text-text-faint" aria-live="polite">
          {saveState === "saving" ? "Saving…" : saveState === "saved" ? "Saved" : ""}
        </span>
      </div>

      {/* Side by side on narrow screens to keep the panel short, stacked once
          there is a column to fill. */}
      <div className="flex gap-2 lg:flex-col">
        <button
          type="button"
          onClick={onDownload}
          disabled={downloading || disabled}
          className="btn neon-cta flex-[1.4] rounded-full font-semibold lg:flex-none lg:w-full"
        >
          {downloading ? "Generating…" : "Download PDF"}
        </button>
        <button
          type="button"
          onClick={onPreview}
          aria-pressed={preview}
          className="btn btn-outline flex-1 lg:w-full lg:flex-none"
        >
          {preview ? "Keep editing" : "Preview"}
        </button>
      </div>

      <div className="mt-3 flex items-end gap-3 border-t border-border pt-3 lg:mt-4 lg:block lg:pt-4">
        <div className="min-w-0 flex-1 lg:mb-4">
          <label
            htmlFor="page-size"
            className="mb-1.5 block text-[10.5px] font-medium uppercase tracking-wider text-text-faint"
          >
            Paper size
          </label>
          <select
            id="page-size"
            value={pageSize}
            onChange={(e) => onPageSize(e.target.value as PageSize)}
            className="h-[2.125rem] w-full rounded-[7px] border border-border-strong bg-surface px-2 text-[13px] text-text focus:border-accent focus:outline-none"
          >
            <option value="A4">A4 (210 × 297 mm)</option>
            <option value="Letter">US Letter (8.5 × 11 in)</option>
          </select>
        </div>

        <div className="shrink-0">
          <button
            type="button"
            onClick={onClear}
            className="btn btn-outline w-full"
          >
            Clear invoice
          </button>
          <p className="mt-2 hidden text-[11.5px] leading-snug text-text-faint lg:block">
            Empties every field and forgets the saved draft.
          </p>
        </div>
      </div>
    </div>
  );
}
