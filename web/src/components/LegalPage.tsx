import type { ReactNode } from "react";

import { PageShell } from "@/components/PageShell";
import { CONTACT_EMAIL } from "@/lib/site";

/**
 * Set to true once the owner has had the text checked. Until then both pages
 * say they are drafts, so an unreviewed policy can't quietly go live.
 */
const REVIEWED = false;

export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <PageShell title={title}>
      <article className="panel prose mx-auto max-w-[720px] px-6 py-8 sm:px-10">
        {!REVIEWED && (
          <p>
            <strong>Draft.</strong> This page has not been reviewed yet and may change.
          </p>
        )}
        {children}
        {CONTACT_EMAIL && (
          <>
            <h2>Contact</h2>
            <p>
              Questions about this page? Write to{" "}
              <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
            </p>
          </>
        )}
      </article>
    </PageShell>
  );
}
