import type { ReactNode } from "react";

import { Aurora } from "./Aurora";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";

/** Shared frame for the secondary pages, so they share the page backdrop. */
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
    <>
      <Aurora />
      <div className="page min-h-screen">
        <SiteHeader />
        <div className="mx-auto max-w-[1500px] px-6 pb-12 pt-16 text-center sm:px-8">
          <h1 className="display display-gradient text-[clamp(30px,5vw,52px)]">
            {title}
          </h1>
          {lead && (
            <p className="mx-auto mt-6 max-w-[540px] text-[15px] leading-relaxed text-text-muted">
              {lead}
            </p>
          )}
        </div>
        {children && (
          <main className="mx-auto max-w-[1500px] px-6 pb-20 sm:px-8">{children}</main>
        )}
        <SiteFooter />
      </div>
    </>
  );
}
