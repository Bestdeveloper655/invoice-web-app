"use client";

import Link from "next/link";

import { useAuth } from "@/components/AuthProvider";
import { Icon } from "@/components/Icon";
import { Menu, MenuButton, MenuLink } from "@/components/Menu";
import type { User } from "@/lib/auth";
import { useTheme } from "@/lib/useTheme";

const NAV = [
  { href: "/history", label: "History" },
  { href: "/guides", label: "Guides" },
  { href: "/pricing", label: "Pricing" },
  { href: "/help", label: "Help" },
];

export function SiteHeader() {
  const { theme, toggle } = useTheme();

  return (
    <header className="relative z-10 border-b border-border bg-surface">
      <div className="mx-auto flex h-[64px] max-w-[1368px] items-center gap-2 px-4 sm:gap-8 sm:px-6">
        <Logo />

        <nav className="hidden items-center gap-7 md:flex">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="text-[15px] font-medium text-text-muted transition hover:text-text"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-1.5 sm:gap-3.5">
          <button
            type="button"
            onClick={toggle}
            aria-label={
              theme === "dark" ? "Switch to light theme" : "Switch to dark theme"
            }
            className="grid h-10 w-10 cursor-pointer place-items-center max-[350px]:hidden rounded-[6px] text-text-muted transition hover:bg-surface-2 hover:text-text"
          >
            <Icon name={theme === "dark" ? "sun" : "moon"} className="h-[18px] w-[18px]" />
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
          className="hidden text-[15px] font-medium text-text-muted transition hover:text-text sm:inline"
        >
          Sign in
        </Link>
        <Link href="/signup" className="btn btn-primary h-[38px] px-3 text-[14px] sm:px-5">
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
      buttonClass="flex items-center gap-2.5 rounded-full border border-border-strong bg-surface py-1 pl-1 pr-1 transition hover:border-text-muted sm:pr-3"
      button={
        <>
          <span
            className="grid h-7 w-7 place-items-center rounded-full bg-accent text-[12px] font-bold text-accent-text"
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
        button={<Icon name="menu" className="h-[18px] w-[18px]" />}
        buttonClass="grid h-10 w-10 place-items-center rounded-[6px] border border-border-strong bg-surface"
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

export function Logo() {
  return (
    <Link href="/" aria-label="InvoiceKite AI home" className="flex shrink-0 items-center gap-2">
      <svg aria-hidden viewBox="0 0 32 32" className="h-7 w-7 text-accent sm:h-8 sm:w-8">
        <path d="M18 2 29 12 13 25 9 9Z" fill="currentColor" />
        <path d="M18 2 13 25M9 9l20 3" stroke="var(--surface)" strokeWidth="1.5" />
        <path
          d="M13 25c-3 0-2 4-5 4s-2-3-5-2"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
      <span className="whitespace-nowrap text-[17px] font-bold tracking-[-0.01em] sm:text-[20px]">
        InvoiceKite <span className="text-accent">AI</span>
      </span>
    </Link>
  );
}
