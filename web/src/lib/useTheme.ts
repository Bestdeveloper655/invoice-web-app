"use client";

import { useCallback, useEffect, useState } from "react";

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
  const [theme, setThemeState] = useState<Theme>("light");

  useEffect(() => {
    setThemeState(document.documentElement.classList.contains("dark") ? "dark" : "light");
  }, []);

  const setTheme = useCallback((next: Theme) => {
    document.documentElement.classList.toggle("dark", next === "dark");
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Private mode — the theme just won't persist.
    }
    setThemeState(next);
  }, []);

  const toggle = useCallback(() => {
    setTheme(theme === "dark" ? "light" : "dark");
  }, [theme, setTheme]);

  return { theme, setTheme, toggle };
}

/** Runs before paint. Kept as a string so it can be inlined in <head>. */
export const THEME_INIT_SCRIPT = `
(function(){try{
  var s = localStorage.getItem('${STORAGE_KEY}');
  var dark = s ? s === 'dark'
    : window.matchMedia('(prefers-color-scheme: dark)').matches;
  if (dark) document.documentElement.classList.add('dark');
}catch(e){}})();
`;
