"use client";

import Link from "next/link";

import { useTheme } from "@/lib/useTheme";

/**
 * Top navigation.
 *
 * Sits inside the neon band, so it carries the band's own light-on-dark
 * tokens rather than the themed app palette.
 */
export function SiteHeader() {
  const { theme, toggle } = useTheme();

  return (
    <header className="relative z-10">
      <div className="mx-auto flex h-[60px] max-w-[1180px] items-center gap-8 px-5">
        <Logo />

        <nav className="hidden items-center gap-7 md:flex">
          <Link href="/history" className="neon-link">
            History
          </Link>
          <Link href="/help" className="neon-link">
            Help
          </Link>
        </nav>

        <div className="ml-auto flex items-center gap-2.5">
          <button
            type="button"
            onClick={toggle}
            aria-label={
              theme === "dark" ? "Switch to light theme" : "Switch to dark theme"
            }
            title={theme === "dark" ? "Light theme" : "Dark theme"}
            className="neon-outline flex h-[34px] w-[34px] items-center justify-center rounded-full text-sm"
          >
            {theme === "dark" ? "☀" : "☾"}
          </button>

          <Link
            href="/login"
            className="neon-link hidden px-2 py-1.5 sm:inline-block"
          >
            Sign in
          </Link>
          <Link
            href="/signup"
            className="neon-cta inline-flex h-[34px] items-center rounded-full px-4 text-[13px] font-semibold"
          >
            Sign up
          </Link>
        </div>
      </div>
    </header>
  );
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="flex shrink-0 items-center gap-2.5">
      {/* The mark is the same aurora as the hero, shrunk into a rounded
          square — so the brand and the background are visibly one idea. */}
      <span
        aria-hidden
        className="relative flex h-[30px] w-[30px] items-center justify-center overflow-hidden rounded-[9px]"
        style={{
          background:
            "radial-gradient(70% 70% at 30% 25%, #7b2ff7 0%, transparent 70%)," +
            "radial-gradient(75% 75% at 78% 40%, #ff2e9f 0%, transparent 72%)," +
            "radial-gradient(80% 80% at 55% 92%, #21d4fd 0%, transparent 70%), #140b2e",
        }}
      >
        <span className="text-[13px] font-semibold text-white/95">AI</span>
      </span>
      {!compact && (
        <span className="text-[15px] font-medium tracking-[-0.01em] text-[color:var(--neon-ink)]">
          Invoice Generator
        </span>
      )}
    </Link>
  );
}
