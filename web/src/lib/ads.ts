/**
 * AdSense settings. With no publisher id nothing about ads exists on the site:
 * no script, no slots and no cookie banner.
 *
 * Each is read by its full name because Next.js replaces these at build time
 * and can't follow a computed one.
 */
export const AD_CLIENT = process.env.NEXT_PUBLIC_ADSENSE_CLIENT ?? "";

/** Draw labelled boxes where the ads will be. For looking at the layout before
 *  Google has approved the site; ignored once there is a publisher id. */
export const AD_PREVIEW = !AD_CLIENT && process.env.NEXT_PUBLIC_ADS_PREVIEW === "1";

/** Whether free visitors see ads, and so whether there are any to remove. */
export const ADS_ON = AD_CLIENT !== "" || AD_PREVIEW;

export const AD_SLOTS = {
  editor: process.env.NEXT_PUBLIC_ADSENSE_SLOT_EDITOR ?? "",
  side: process.env.NEXT_PUBLIC_ADSENSE_SLOT_SIDE ?? "",
  history: process.env.NEXT_PUBLIC_ADSENSE_SLOT_HISTORY ?? "",
  guide: process.env.NEXT_PUBLIC_ADSENSE_SLOT_GUIDE ?? "",
} as const;
