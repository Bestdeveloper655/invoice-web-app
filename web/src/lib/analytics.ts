/**
 * Visitor counts through Plausible, which sets no cookies and so needs no
 * consent. Blank turns it off and nothing is loaded.
 */
export const ANALYTICS_DOMAIN = process.env.NEXT_PUBLIC_PLAUSIBLE_DOMAIN ?? "";
export const ANALYTICS_SRC =
  process.env.NEXT_PUBLIC_PLAUSIBLE_SRC || "https://plausible.io/js/script.manual.js";

type Send = (event: string, options?: { u?: string }) => void;
declare global {
  interface Window {
    plausible?: Send & { q?: unknown[] };
  }
}

/** Count something, under the page's address with any private part removed. */
export function count(event: "pageview" | "Signup" | "PDF download" | "Upgrade", url: string): void {
  if (!ANALYTICS_DOMAIN) return;
  // Plausible's own stand-in, which holds events until its script has loaded.
  window.plausible ??= Object.assign(
    (...args: Parameters<Send>) => {
      (window.plausible!.q ??= []).push(args);
    },
    { q: [] as unknown[] },
  );
  window.plausible(event, { u: url });
}
