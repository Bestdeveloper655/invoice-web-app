"use client";

import { usePathname } from "next/navigation";
import Script from "next/script";
import { useEffect } from "react";

import { ANALYTICS_DOMAIN, ANALYTICS_SRC, count } from "@/lib/analytics";
import { privateUrl } from "@/lib/privateUrl";

/** Counts page views. Renders nothing at all until a domain is configured. */
export function Analytics() {
  const pathname = usePathname();

  useEffect(() => {
    count("pageview", privateUrl(window.location.origin + pathname));
  }, [pathname]);

  if (!ANALYTICS_DOMAIN) return null;
  return (
    <Script src={ANALYTICS_SRC} data-domain={ANALYTICS_DOMAIN} strategy="afterInteractive" />
  );
}
