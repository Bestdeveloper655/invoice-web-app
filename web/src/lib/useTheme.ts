"use client";

import { useCallback, useSyncExternalStore } from "react";

export type Theme = "light" | "dark";

const STORAGE_KEY = "invoice:theme";

/**
 * Theme state.
 *
 * The class is applied by an inline script in the document head before React
 * hydrates (see layout.tsx) — doing it here alone would flash the wrong theme
 * on every page load.
 */
export function useTheme() {
  const theme = useSyncExternalStore<Theme>(subscribe, current, () => "light");

  const toggle = useCallback(() => {
    const next: Theme = current() === "dark" ? "light" : "dark";
    document.documentElement.classList.toggle("dark", next === "dark");
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Private mode — the theme just won't persist.
    }
  }, []);

  return { theme, toggle };
}

/** The class on <html> is the one record of which theme is showing. */
function current(): Theme {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

function subscribe(notify: () => void) {
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, { attributeFilter: ["class"] });
  return () => observer.disconnect();
}

/**
 * Runs before paint. Kept as a string so it can be inlined in <head>.
 *
 * Light is the default: the pastel aurora is the headline look, and it is the
 * theme the design was drawn for. A stored choice still wins, and the OS
 * preference is deliberately not consulted — a visitor on a dark-mode machine
 * should still see the intended first impression.
 */
export const THEME_INIT_SCRIPT = `
(function(){try{
  if (localStorage.getItem('${STORAGE_KEY}') === 'dark') {
    document.documentElement.classList.add('dark');
  }
}catch(e){}})();
`;
