"use client";

/**
 * Intro band.
 *
 * The two calls to action are the real ones — the same preview and download the
 * controls expose — so a visitor can act without scrolling to find them.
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
    <section className="mx-auto max-w-[840px] px-6 pb-14 pt-20 text-center sm:pt-24">
      <p className="eyebrow">Free · No signup required</p>

      <h1 className="hero-title my-7 text-[clamp(42px,7.2vw,84px)]">
        AI Invoice
        <br />
        Generator
      </h1>

      <p className="mx-auto mb-10 max-w-[560px] text-[16.5px] leading-[1.65] text-text-muted">
        Describe the job in plain words, or drop in a photo of a handwritten bill
        — and get a clean, professional PDF invoice in under a minute.
        Multi-currency, tax and discounts included.
      </p>

      <div className="flex flex-wrap items-center justify-center gap-4">
        <button
          type="button"
          onClick={onPreview}
          disabled={disabled}
          className="btn btn-ghost h-[50px] px-8 text-[15px] disabled:opacity-50"
        >
          Preview
        </button>
        <button
          type="button"
          onClick={onDownload}
          disabled={downloading || disabled}
          className="btn btn-neon h-[50px] px-8 text-[15px] font-bold"
        >
          {downloading ? "Generating…" : "Download PDF"}
        </button>
      </div>

      <p className="mt-6 text-[12.5px] text-text-faint">
        Your draft stays in this browser until you download, save, or use AI.
      </p>
    </section>
  );
}
