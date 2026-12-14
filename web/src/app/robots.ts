import type { MetadataRoute } from "next";

import { SITE_URL } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    // Shared invoices (/i/…) are left crawlable on purpose: they carry a
    // noindex tag, and a crawler that is blocked never gets to read it.
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/admin", "/pay"] },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
