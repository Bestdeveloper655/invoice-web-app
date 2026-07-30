"use client";

import Link from "next/link";

import { useTheme } from "@/lib/useTheme";

export function SiteHeader() {
  const { theme, toggle } = useTheme();

  return (
    <header className="relative z-10">
      <div className="mx-auto flex h-[68px] max-w-[1500px] items-center gap-8 px-5 sm:px-8">
        <Logo />

        <nav className="hidden items-center gap-7 md:flex">
          <Link
            href="/history"
            className="text-[14.5px] font-medium text-text-muted transition hover:text-text"
          >
            History
          </Link>
          <Link
            href="/help"
            className="text-[14.5px] font-medium text-text-muted transition hover:text-text"
          >
            Help
          </Link>
        </nav>

        <div className="ml-auto flex items-center gap-3.5">
          <button
            type="button"
            onClick={toggle}
            aria-label={
              theme === "dark" ? "Switch to light theme" : "Switch to dark theme"
            }
            className="grid h-10 w-10 place-items-center rounded-full border border-border-strong bg-surface-2 text-[17px] backdrop-blur-md transition hover:rotate-[20deg]"
          >
            {theme === "dark" ? "☀️" : "🌙"}
          </button>

          <Link
            href="/login"
            className="hidden text-[14.5px] font-medium text-text-muted transition hover:text-text sm:inline"
          >
            Sign in
          </Link>
          <Link href="/signup" className="btn btn-neon h-[38px] px-5 text-[14px]">
            Sign up
          </Link>
        </div>
      </div>
    </header>
  );
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="flex shrink-0 items-center gap-3">
      {/* Shadow comes from the theme's own button shadow rather than a fixed
          colour — a pink glow belongs to the neon theme, not the chrome one. */}
      <span
        aria-hidden
        className="grid h-[34px] w-[34px] place-items-center rounded-[9px] text-[12px] font-extrabold text-white"
        style={{ background: "var(--btn-grad)", boxShadow: "var(--btn-shadow)" }}
      >
        AI
      </span>
      {!compact && (
        <span className="text-[17px] font-bold tracking-[-0.01em]">
          Invoice Generator
        </span>
      )}
    </Link>
  );
}
