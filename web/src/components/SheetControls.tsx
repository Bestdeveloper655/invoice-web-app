"use client";

import type { PageSize } from "@/lib/invoice/types";

/**
 * Document controls, parked beside the sheet rather than in the toolbar.
 *
 * These are settings you touch once (paper size) or rarely (clear), so they do
 * not belong next to the actions you use constantly. Renders as a stacked
 * panel next to the sheet on wide screens and a single row above it on narrow
 * ones.
 */
export function SheetControls({
  pageSize,
  onPageSize,
  onClear,
}: {
  pageSize: PageSize;
  onPageSize: (size: PageSize) => void;
  onClear: () => void;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface p-3.5 lg:p-4">
      <div className="flex items-center gap-3 lg:block">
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

        <div className="shrink-0 lg:border-t lg:border-border lg:pt-4">
          <button
            type="button"
            onClick={onClear}
            className="btn btn-outline mt-[1.35rem] w-full lg:mt-0"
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
