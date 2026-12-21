import type { MetadataRoute } from "next";

import { GENERATORS } from "@/lib/generators";
import { listGuides } from "@/lib/guides";
import { SITE_URL } from "@/lib/site";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const guides = await listGuides();
  return [
    ...Object.values(GENERATORS).map(({ path }) => ({ url: `${SITE_URL}${path}` })),
    ...["/pricing", "/guides", "/help", "/developers", "/privacy", "/terms"].map((path) => ({
      url: `${SITE_URL}${path}`,
    })),
    ...guides.map((guide) => ({
      url: `${SITE_URL}/guides/${guide.slug}`,
      lastModified: guide.updated,
    })),
  ];
}
