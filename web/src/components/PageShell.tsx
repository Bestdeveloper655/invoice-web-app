import type { ReactNode } from "react";

import { SiteHeader } from "./SiteHeader";

/** Shared frame for the secondary pages, so they carry the same neon band. */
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
      <div className="neon">
        <SiteHeader />
        <div className="relative z-10 mx-auto max-w-[1180px] px-5 pb-20 pt-12">
          <h1 className="neon-display text-[30px] text-[color:var(--neon-ink)] sm:text-[40px]">
            {title}
          </h1>
          {lead && (
            <p className="mt-5 max-w-[520px] text-[14.5px] leading-relaxed text-[color:var(--neon-ink-soft)]">
              {lead}
            </p>
          )}
        </div>
      </div>
      {children && (
        <main className="mx-auto max-w-[1180px] px-5 py-14">{children}</main>
      )}
    </div>
  );
}
