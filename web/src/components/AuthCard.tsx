"use client";

import Link from "next/link";

/**
 * The shell every auth screen sits in — sign in, sign up, forgot, reset.
 *
 * Extracted once there were four of them: the card, the heading pair, the
 * error banner and the guest escape hatch were being copied, and a copied
 * error banner is how one screen quietly stops announcing failures to a
 * screen reader while the others still do.
 */
export function AuthCard({
  title,
  lead,
  error,
  children,
  footer,
}: {
  title: string;
  lead: string;
  error?: string | null;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-[420px]">
      <div className="form-card p-6 sm:p-8">
        <h1 className="display mb-1.5 text-[26px] font-extrabold tracking-[-0.01em]">
          {title}
        </h1>
        <p className="mb-6 text-[13.5px]" style={{ color: "var(--form-label)" }}>
          {lead}
        </p>

        {error && (
          <div
            role="alert"
            className="mb-5 rounded-lg border px-3.5 py-2.5 text-[13px]"
            style={{
              background: "var(--danger-soft)",
              borderColor: "var(--danger)",
              color: "var(--danger)",
            }}
          >
            {error}
          </div>
        )}

        {children}

        {footer && (
          <p
            className="mt-5 text-center text-[13px]"
            style={{ color: "var(--form-label)" }}
          >
            {footer}
          </p>
        )}
      </div>

      <p className="mt-4 text-center text-[12.5px] text-text-faint">
        You can keep making invoices without an account —{" "}
        <Link href="/" className="underline underline-offset-2 hover:text-text">
          go back
        </Link>
        .
      </p>
    </div>
  );
}

/** A link styled as the card's inline call to action. */
export function AuthLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="font-semibold underline-offset-2 hover:underline"
      style={{ color: "var(--form-focus)" }}
    >
      {children}
    </Link>
  );
}
