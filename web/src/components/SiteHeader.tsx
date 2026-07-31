"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { useAuth } from "@/components/AuthProvider";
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

          <AccountArea />
        </div>
      </div>
    </header>
  );
}

/**
 * Signed-out: Sign in / Sign up. Signed-in: the account menu.
 *
 * Renders nothing at all while the first /auth/me is in flight — showing
 * "Sign up" and then swapping it for the user's name a moment later reads as a
 * glitch, and is worse than a brief gap.
 */
function AccountArea() {
  const { user, loading } = useAuth();

  if (loading) {
    return <div className="h-[38px] w-[92px]" aria-hidden />;
  }

  if (!user) {
    return (
      <>
        <Link
          href="/login"
          className="hidden text-[14.5px] font-medium text-text-muted transition hover:text-text sm:inline"
        >
          Sign in
        </Link>
        <Link href="/signup" className="btn btn-neon h-[38px] px-5 text-[14px]">
          Sign up
        </Link>
      </>
    );
  }

  return <AccountMenu />;
}

function AccountMenu() {
  const { user, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const router = useRouter();

  // Close on outside click and on Escape — a menu you can only dismiss by
  // clicking the trigger again is a common and avoidable annoyance.
  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!user) return null;

  const label = user.name?.trim() || user.email;
  const initial = label.charAt(0).toUpperCase();

  return (
    <div className="relative" ref={wrap}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex items-center gap-2.5 rounded-full border border-border-strong bg-surface-2 py-1 pl-1 pr-3 backdrop-blur-md transition hover:border-text-muted"
      >
        <span
          className="grid h-7 w-7 place-items-center rounded-full text-[12px] font-bold text-white"
          style={{ background: "var(--btn-grad)" }}
          aria-hidden
        >
          {initial}
        </span>
        <span className="hidden max-w-[140px] truncate text-[13.5px] font-medium sm:block">
          {label}
        </span>
      </button>

      {open && (
        <div
          role="menu"
          className="panel absolute right-0 top-[calc(100%+8px)] w-[220px] overflow-hidden p-1.5"
        >
          <div className="border-b border-border px-2.5 py-2">
            <div className="truncate text-[13px] font-medium">{user.name || "Account"}</div>
            <div className="truncate text-[12px] text-text-faint">{user.email}</div>
          </div>

          <MenuLink href="/history" onSelect={() => setOpen(false)}>
            Invoice history
          </MenuLink>
          <MenuLink href="/help" onSelect={() => setOpen(false)}>
            Help
          </MenuLink>

          <button
            type="button"
            role="menuitem"
            onClick={async () => {
              setOpen(false);
              await signOut();
              router.push("/");
            }}
            className="mt-1 w-full rounded-md px-2.5 py-2 text-left text-[13px] text-text-muted transition hover:bg-surface-2 hover:text-text"
          >
            Log out
          </button>
        </div>
      )}
    </div>
  );
}

function MenuLink({
  href,
  onSelect,
  children,
}: {
  href: string;
  onSelect: () => void;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      role="menuitem"
      onClick={onSelect}
      className="mt-1 block rounded-md px-2.5 py-2 text-[13px] text-text-muted transition hover:bg-surface-2 hover:text-text"
    >
      {children}
    </Link>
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
