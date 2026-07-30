"use client";

import type { PageSize } from "@/lib/invoice/types";
import type { SaveState } from "@/lib/useInvoice";

/**
 * Controls for the whole document, above the form and preview.
 *
 * A card rather than a sticky strip: the strip cut a hard opaque line across
 * the page gradient, which is what got it removed. Preview only appears below
 * `xl`, where the two panels collapse into one and the button has something to
 * toggle between.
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
    <div className="panel flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3">
      <div className="flex items-baseline gap-2.5">
        <span className="text-[13px] font-medium text-text">Your invoice</span>
        <span className="saved-tick" aria-live="polite">
          {saveState === "saving" ? "Saving…" : saveState === "saved" ? "Saved" : ""}
        </span>
      </div>

      <div className="ml-auto flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-[12px] text-text-muted">
          <span className="hidden sm:inline">Paper</span>
          <select
            value={pageSize}
            onChange={(e) => onPageSize(e.target.value as PageSize)}
            aria-label="Paper size"
            className="input h-[2.25rem] w-auto px-2 py-0 text-[13px]"
          >
            <option value="A4">A4</option>
            <option value="Letter">US Letter</option>
          </select>
        </label>

        <button type="button" onClick={onClear} className="btn btn-quiet">
          Clear
        </button>

        {/* Above xl both panels are on screen, so there is nothing to toggle. */}
        <button
          type="button"
          onClick={onPreview}
          aria-pressed={preview}
          className="btn btn-ghost xl:hidden"
        >
          {preview ? "Edit" : "Preview"}
        </button>

        <button
          type="button"
          onClick={onDownload}
          disabled={downloading || disabled}
          className="btn btn-neon"
        >
          {downloading ? "Generating…" : "Download PDF"}
        </button>
      </div>
    </div>
  );
}
