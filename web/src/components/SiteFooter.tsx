import Link from "next/link";

import { Logo } from "./SiteHeader";

/**
 * Site footer.
 *
 * Three jobs: say what the product is, link the pages that exist, and give the
 * signup CTA one more placement for anyone who scrolled the whole way without
 * taking the one in the header.
 */
export function SiteFooter() {
  const year = new Date().getFullYear();

  return (
    <footer className="px-5 pb-10 sm:px-8">
      <div className="panel mx-auto max-w-[1500px] px-6 py-8 sm:px-9 sm:py-10">
        <div className="grid gap-9 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1.2fr)]">
          <div>
            <Logo />
            <p className="mt-3.5 max-w-[300px] text-[13px] leading-relaxed text-text-muted">
              A free invoice generator for freelancers, shops and contractors.
              Multi-currency, tax and discounts, straight to a professional PDF.
            </p>
          </div>

          <nav aria-labelledby="footer-nav">
            <h2
              id="footer-nav"
              className="mb-3.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-text-faint"
            >
              Product
            </h2>
            <ul className="space-y-2.5 text-[13.5px]">
              <FooterLink href="/">New invoice</FooterLink>
              <FooterLink href="/history">Invoice history</FooterLink>
              <FooterLink href="/help">Help &amp; FAQ</FooterLink>
              <FooterLink href="/login">Sign in</FooterLink>
            </ul>
          </nav>

          <div>
            <h2 className="mb-2 text-[15px] font-semibold">Get started free</h2>
            <p className="mb-4 max-w-[280px] text-[13px] leading-relaxed text-text-muted">
              Create an account to keep your invoice history, save clients, and
              use the AI features.
            </p>
            <Link href="/signup" className="btn btn-neon">
              Sign up free
            </Link>
          </div>
        </div>

        <div className="mt-9 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-border pt-6 text-[12.5px] text-text-faint">
          <span>© {year} AI Invoice Generator. All rights reserved.</span>
          <span className="ml-auto flex flex-wrap gap-x-5 gap-y-2">
            <FooterMinorLink href="/help">Privacy</FooterMinorLink>
            <FooterMinorLink href="/help">Terms</FooterMinorLink>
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
