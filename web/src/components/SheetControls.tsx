"use client";

import {
  DEFAULT_STYLE,
  FONTS,
  TEMPLATES,
  type Style,
} from "@/lib/invoice/style";
import type { PageSize } from "@/lib/invoice/types";

/**
 * Controls for the whole document, above the form and preview.
 *
 * Preview only appears below `xl`, where the two panels collapse into one and
 * the button has something to toggle between.
 */
export function SheetControls({
  style,
  canStyle,
  onStyle,
  pageSize,
  onPageSize,
  onNew,
  onPreview,
  onDownload,
  onSave,
  saveLabel,
  canSave,
  preview,
  downloading,
}: {
  style: Style;
  /** Pro. The server ignores a custom style from anyone else. */
  canStyle: boolean;
  onStyle: (style: Style) => void;
  pageSize: PageSize;
  onPageSize: (size: PageSize) => void;
  onNew: () => void;
  onPreview: () => void;
  onDownload: () => void;
  /** Absent for guests, who have nowhere to save to. */
  onSave?: () => void;
  saveLabel: string;
  canSave: boolean;
  preview: boolean;
  downloading: boolean;
}) {
  return (
    <div className="panel flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3">
      {canStyle && (
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={style.template}
            onChange={(e) =>
              onStyle({ ...style, template: e.target.value as Style["template"] })
            }
            aria-label="Template"
            className="input h-[2.25rem] w-auto px-2 py-0 text-[13px]"
          >
            {TEMPLATES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
          <select
            value={style.font}
            onChange={(e) => onStyle({ ...style, font: e.target.value as Style["font"] })}
            aria-label="Font"
            className="input h-[2.25rem] w-auto px-2 py-0 text-[13px]"
          >
            {FONTS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
          <input
            type="color"
            value={style.accent}
            onChange={(e) => onStyle({ ...style, accent: e.target.value })}
            aria-label="Accent colour"
            title="Accent colour"
            className="input h-[2.25rem] w-11 cursor-pointer p-1"
          />
          {style.accent !== DEFAULT_STYLE.accent && (
            <button
              type="button"
              onClick={() => onStyle({ ...style, accent: DEFAULT_STYLE.accent })}
              className="btn btn-quiet px-2"
            >
              Reset colour
            </button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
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

        <button type="button" onClick={onNew} className="btn btn-quiet">
          New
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

        {onSave && (
          <button
            type="button"
            onClick={onSave}
            disabled={!canSave}
            className="btn btn-ghost disabled:opacity-55"
          >
            {saveLabel}
          </button>
        )}

        <button
          type="button"
          onClick={onDownload}
          disabled={downloading}
          className="btn btn-neon"
        >
          {downloading ? "Generating…" : "Download PDF"}
        </button>
      </div>
    </div>
  );
}
