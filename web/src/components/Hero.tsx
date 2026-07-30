"use client";

/**
 * Intro band.
 *
 * The two calls to action are the real ones — the same preview and download
 * the toolbar exposes — so a visitor never has to hunt for them after
 * scrolling. Preview also scrolls down, since previewing something you cannot
 * see is meaningless.
 */
export function Hero({
  onPreview,
  onDownload,
  downloading,
  disabled,
}: {
  onPreview: () => void;
  onDownload: () => void;
  downloading: boolean;
  disabled: boolean;
}) {
  return (
    /* Generous bottom padding is load-bearing, not decorative: it keeps the
       hero's light-on-dark text clear of the band's bottom fade, which resolves
       to near-white in the light theme. */
    <section className="relative z-10 mx-auto max-w-[1180px] px-5 pb-44 pt-14 sm:pb-56 sm:pt-20">
      <div className="mx-auto max-w-[720px] text-center">
        <p className="neon-sub mb-5 text-[11px] text-[color:var(--neon-ink-faint)]">
          Free · No signup required
        </p>

        <h1 className="neon-display text-[38px] text-[color:var(--neon-ink)] sm:text-[54px]">
          AI Invoice
          <br />
          Generator
        </h1>

        <p className="mx-auto mt-6 max-w-[520px] text-[14.5px] leading-relaxed text-[color:var(--neon-ink-soft)]">
          Describe the job in plain words, or drop in a photo of a handwritten
          bill — and get a clean, professional PDF invoice in under a minute.
          Multi-currency, tax and discounts included.
        </p>

        <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onPreview}
            disabled={disabled}
            className="neon-outline inline-flex h-11 items-center rounded-full px-7 text-[13.5px] disabled:opacity-50"
          >
            Preview
          </button>
          <button
            type="button"
            onClick={onDownload}
            disabled={downloading || disabled}
            className="neon-cta inline-flex h-11 items-center rounded-full px-7 text-[13.5px] font-semibold tracking-wide"
          >
            {downloading ? "Generating…" : "Download PDF"}
          </button>
        </div>

        <p className="mt-7 text-[12px] text-[color:var(--neon-ink-faint)]">
          Nothing leaves your browser until you download.
        </p>
      </div>
    </section>
  );
}
