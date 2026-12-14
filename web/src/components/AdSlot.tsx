"use client";

import { useEffect, useRef } from "react";

import { useAuth } from "@/components/AuthProvider";
import { AD_CLIENT, AD_SLOTS } from "@/lib/ads";
import { useConsent, type Consent } from "@/lib/consent";

type AdsQueue = Array<Record<string, never>> & { requestNonPersonalizedAds?: 0 | 1 };
declare global {
  interface Window {
    adsbygoogle?: AdsQueue;
  }
}

/**
 * One ad, for guests and free users only.
 *
 * Nothing is rendered or downloaded until the server has said which plan the
 * visitor is on, so a Pro user's browser never sees any ad code. Nor before
 * they have answered the cookie question; declining gets non-personalized ads.
 */
export function AdSlot({
  placement,
  className = "",
}: {
  placement: keyof typeof AD_SLOTS;
  className?: string;
}) {
  const { loading, isPro } = useAuth();
  const consent = useConsent();
  const slot = AD_SLOTS[placement];

  if (!AD_CLIENT || !slot || loading || isPro || !consent) return null;
  return <Ad key={consent} slot={slot} consent={consent} className={className} />;
}

function Ad({
  slot,
  consent,
  className,
}: {
  slot: string;
  consent: Consent;
  className: string;
}) {
  const requested = useRef(false);

  useEffect(() => {
    if (requested.current) return;
    requested.current = true;
    const queue: AdsQueue = (window.adsbygoogle ??= []);
    queue.requestNonPersonalizedAds = consent === "granted" ? 0 : 1;
    loadScript();
    queue.push({});
  }, [consent]);

  return (
    <aside aria-label="Advertisement" className={`no-print min-h-[100px] ${className}`}>
      <ins
        className="adsbygoogle block"
        data-ad-client={AD_CLIENT}
        data-ad-slot={slot}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </aside>
  );
}

function loadScript() {
  const id = "adsense-script";
  if (document.getElementById(id)) return;
  const script = document.createElement("script");
  script.id = id;
  script.async = true;
  script.crossOrigin = "anonymous";
  script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(AD_CLIENT)}`;
  document.head.appendChild(script);
}
