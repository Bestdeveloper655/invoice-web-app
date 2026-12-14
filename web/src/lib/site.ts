export const SITE_NAME = "AI Invoice Generator";

/** The public address, for links that have to be absolute. */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"
).replace(/\/$/, "");

/** Shown on the privacy and terms pages. Blank leaves the line out. */
export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? "";
