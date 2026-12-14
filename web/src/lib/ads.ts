/**
 * AdSense settings. With no publisher id nothing about ads exists on the site:
 * no script, no slots and no cookie banner.
 *
 * Each is read by its full name because Next.js replaces these at build time
 * and can't follow a computed one.
 */
export const AD_CLIENT = process.env.NEXT_PUBLIC_ADSENSE_CLIENT ?? "";

export const AD_SLOTS = {
  editor: process.env.NEXT_PUBLIC_ADSENSE_SLOT_EDITOR ?? "",
  history: process.env.NEXT_PUBLIC_ADSENSE_SLOT_HISTORY ?? "",
  guide: process.env.NEXT_PUBLIC_ADSENSE_SLOT_GUIDE ?? "",
} as const;
