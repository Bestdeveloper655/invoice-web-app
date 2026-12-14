"use client";

import Link from "next/link";

import { useAuth } from "@/components/AuthProvider";
import { Menu, MenuButton, MenuLink } from "@/components/Menu";
import type { User } from "@/lib/auth";
import { useTheme } from "@/lib/useTheme";

const NAV = [
  { href: "/history", label: "History" },
  { href: "/pricing", label: "Pricing" },
  { href: "/guides", label: "Guides" },
  { href: "/help", label: "Help" },
];

export function SiteHeader() {
  const { theme, toggle } = useTheme();

  return (
    <header className="relative z-10">
      <div className="mx-auto flex h-[68px] max-w-[1500px] items-center gap-3 px-4 sm:gap-8 sm:px-8">
        <Logo />

        <nav className="hidden items-center gap-7 md:flex">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="text-[14.5px] font-medium text-text-muted transition hover:text-text"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2 sm:gap-3.5">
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
          <MobileNav />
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

  return <AccountMenu user={user} />;
}

function AccountMenu({ user }: { user: User }) {
  const { isPro, signOut } = useAuth();
  const label = user.name?.trim() || user.email;

  return (
    <Menu
      label={`Account menu for ${label}`}
      buttonClass="flex items-center gap-2.5 rounded-full border border-border-strong bg-surface-2 py-1 pl-1 pr-1 backdrop-blur-md transition hover:border-text-muted sm:pr-3"
      button={
        <>
          <span
            className="grid h-7 w-7 place-items-center rounded-full text-[12px] font-bold text-white"
            style={{ background: "var(--btn-grad)" }}
            aria-hidden
          >
            {label.charAt(0).toUpperCase()}
          </span>
          <span className="hidden max-w-[140px] truncate text-[13.5px] font-medium sm:block">
            {label}
          </span>
        </>
      }
    >
      {(close) => (
        <>
          <div className="mb-1 border-b border-border px-2.5 py-2">
            <div className="truncate text-[13px] font-medium">
              {user.name || "Account"}
              {isPro && <span className="ml-1.5 text-text-faint">Pro</span>}
            </div>
            <div className="truncate text-[12px] text-text-faint">{user.email}</div>
            {user.team_owner && (
              <div className="truncate text-[12px] text-text-faint">
                Working in {user.team_owner}&apos;s account
              </div>
            )}
          </div>
          <MenuLink href="/history" onSelect={close}>
            Invoice history
          </MenuLink>
          {isPro && (
            <MenuLink href="/clients" onSelect={close}>
              Clients
            </MenuLink>
          )}
          {isPro && (
            <MenuLink href="/recurring" onSelect={close}>
              Recurring
            </MenuLink>
          )}
          <MenuLink href="/settings" onSelect={close}>
            Settings
          </MenuLink>
          {user.is_admin && (
            <MenuLink href="/admin" onSelect={close}>
              Admin
            </MenuLink>
          )}
          <MenuButton
            onSelect={() => {
              close();
              void signOut();
            }}
          >
            Log out
          </MenuButton>
        </>
      )}
    </Menu>
  );
}

/** The links that don't fit in a phone's header. */
function MobileNav() {
  const { user } = useAuth();
  return (
    <div className="md:hidden">
      <Menu
        label="Menu"
        button="☰"
        buttonClass="grid h-10 w-10 place-items-center rounded-full border border-border-strong bg-surface-2 text-[16px]"
      >
        {(close) => (
          <>
            {NAV.map((item) => (
              <MenuLink key={item.href} href={item.href} onSelect={close}>
                {item.label}
              </MenuLink>
            ))}
            {!user && (
              <MenuLink href="/login" onSelect={close}>
                Sign in
              </MenuLink>
            )}
          </>
        )}
      </Menu>
    </div>
  );
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <Link
      href="/"
      aria-label="AI Invoice Generator home"
      className="flex shrink-0 items-center gap-3"
    >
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
        <span className="hidden text-[17px] font-bold tracking-[-0.01em] min-[420px]:inline">
          Invoice Generator
        </span>
      )}
    </Link>
  );
}
