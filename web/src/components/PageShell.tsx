import type { ReactNode } from "react";

import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";

/** Shared frame for the secondary pages. */
export function PageShell({
  title,
  lead,
  children,
}: {
  title: string;
  lead?: string;
  children?: ReactNode;
}) {
  return (
    <div className="min-h-screen">
      <SiteHeader />
      <div className="mb-9 border-b border-border bg-surface px-6 py-8 text-center">
        <h1 className="hero-title text-[28px] sm:text-[34px]">{title}</h1>
        {lead && (
          <p className="mx-auto mt-2 max-w-[600px] text-[16px] leading-relaxed text-text-muted">
            {lead}
          </p>
        )}
      </div>
      {children && (
        // Tall enough to keep the footer out of sight while content loads, so it
        // doesn't jump down the page when that arrives.
        <main className="mx-auto min-h-[85vh] max-w-[1320px] px-6 pb-20 sm:px-8">
          {children}
        </main>
      )}
      <SiteFooter />
    </div>
  );
}
