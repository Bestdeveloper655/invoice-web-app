"use client";

import Link from "next/link";

import { useAuth } from "@/components/AuthProvider";
import { AD_CLIENT } from "@/lib/ads";
import { setConsent, useConsent } from "@/lib/consent";

/** Asks once. Only exists when the site shows ads, and never for Pro. */
export function CookieBanner() {
  const { loading, isPro } = useAuth();
  const consent = useConsent();
  if (!AD_CLIENT || loading || isPro || consent !== null) return null;

  return (
    <section
      aria-label="Cookie choices"
      className="panel no-print fixed inset-x-4 bottom-4 z-50 mx-auto max-w-[640px] p-4 text-[13px] sm:flex sm:items-center sm:gap-4"
      style={{ background: "var(--surface-solid)" }}
    >
      <p className="mb-3 text-text-muted sm:mb-0">
        Ads keep this site free. Allow cookies so they can be personalized?{" "}
        <Link href="/privacy" className="underline underline-offset-2">
          Privacy policy
        </Link>
      </p>
      {/* Same weight on both: refusing has to be as easy as accepting. */}
      <div className="flex shrink-0 gap-2">
        <button type="button" onClick={() => setConsent("denied")} className="btn btn-ghost">
          Decline
        </button>
        <button type="button" onClick={() => setConsent("granted")} className="btn btn-ghost">
          Allow
        </button>
      </div>
    </section>
  );
}

/** Footer link to change the answer later. */
export function CookieSettings() {
  const { isPro } = useAuth();
  const consent = useConsent();
  if (!AD_CLIENT || isPro || !consent) return null;
  return (
    <button
      type="button"
      onClick={() => setConsent(null)}
      className="cursor-pointer transition hover:text-text"
    >
      Cookie settings
    </button>
  );
}
