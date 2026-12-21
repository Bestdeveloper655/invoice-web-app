import Link from "next/link";

import { CookieSettings } from "./CookieConsent";
import { FooterSignUp } from "./FooterSignUp";

const COLUMNS = [
  {
    title: "Make a document",
    links: [
      ["/?new=1", "AI invoice generator"],
      ["/quote-generator", "Quote generator"],
      ["/credit-note-generator", "Credit note generator"],
      ["/purchase-order-generator", "Purchase order generator"],
    ],
  },
  {
    title: "Your account",
    links: [
      ["/history", "Invoice history"],
      ["/settings", "Settings"],
      ["/pricing", "Pricing"],
    ],
  },
  {
    title: "Resources",
    links: [
      ["/guides", "Invoicing guides"],
      ["/help", "Help"],
      ["/developers", "Developer API"],
    ],
  },
] as const;

/** Every page there is, and one more place to sign up. */
export function SiteFooter() {
  const year = new Date().getFullYear();

  return (
    <footer className="border-t border-border px-4 pb-10 pt-9 sm:px-6">
      <div className="mx-auto max-w-[1320px]">
        <div className="grid gap-9 sm:grid-cols-2 lg:grid-cols-4">
          {COLUMNS.map((column) => (
            <nav key={column.title} aria-label={column.title}>
              <h2 className="mb-3 text-[12px] font-semibold uppercase tracking-[0.05em] text-text-faint">
                {column.title}
              </h2>
              <ul className="space-y-2 text-[14px]">
                {column.links.map(([href, label]) => (
                  <FooterLink key={href} href={href}>
                    {label}
                  </FooterLink>
                ))}
              </ul>
            </nav>
          ))}
          <FooterSignUp />
        </div>

        <div className="mt-9 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-border pt-6 text-[12.5px] text-text-faint">
          <span>© {year} InvoiceKite. All rights reserved.</span>
          <span className="ml-auto flex flex-wrap gap-x-5 gap-y-2">
            <FooterMinorLink href="/privacy">Privacy</FooterMinorLink>
            <FooterMinorLink href="/terms">Terms</FooterMinorLink>
            <CookieSettings />
          </span>
        </div>
      </div>
    </footer>
  );
}

function FooterLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <li>
      <Link href={href} className="text-text-muted transition hover:text-text">
        {children}
      </Link>
    </li>
  );
}

function FooterMinorLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Link href={href} className="transition hover:text-text">
      {children}
    </Link>
  );
}
