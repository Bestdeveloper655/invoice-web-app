"use client";

/**
 * Intro band.
 *
 * Deliberately short: the product's whole promise is "start typing", so the
 * hero's job is to name the thing and get out of the way of the invoice
 * directly below it.
 */
export function Hero({ onStart }: { onStart: () => void }) {
  return (
    <section className="relative z-10 mx-auto max-w-[1180px] px-5 pb-24 pt-14 sm:pb-32 sm:pt-20">
      <div className="max-w-[620px]">
        <p className="neon-sub mb-5 text-[11px] text-[color:var(--neon-ink-faint)]">
          Free · No signup required
        </p>

        <h1 className="neon-display text-[38px] text-[color:var(--neon-ink)] sm:text-[54px]">
          AI Invoice
          <br />
          Generator
        </h1>

        <p className="mt-6 max-w-[480px] text-[14.5px] leading-relaxed text-[color:var(--neon-ink-soft)]">
          Describe the job in plain words, or drop in a photo of a handwritten
          bill — and get a clean, professional PDF invoice in under a minute.
          Multi-currency, tax and discounts included.
        </p>

        <div className="mt-9 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onStart}
            className="neon-cta inline-flex h-11 items-center rounded-full px-7 text-[13.5px] font-semibold tracking-wide"
          >
            Create an invoice
          </button>
          <a
            href="#invoice"
            className="neon-outline inline-flex h-11 items-center rounded-full px-6 text-[13.5px]"
          >
            See the template
          </a>
        </div>

        <p className="mt-7 text-[12px] text-[color:var(--neon-ink-faint)]">
          Nothing leaves your browser until you download.
        </p>
      </div>
    </section>
  );
}
