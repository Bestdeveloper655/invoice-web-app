"use client";

import { useSyncExternalStore } from "react";

/**
 * The visitor's answer about advertising cookies.
 *
 * Only ads need it. The sign-in cookie and the local draft are what the site
 * runs on and aren't used to follow anyone.
 */
export type Consent = "granted" | "denied";

const KEY = "invoice:ad-consent";
const listeners = new Set<() => void>();
/** For browsers that refuse storage: the answer then lasts for this visit. */
let memory: Consent | null = null;

function read(): Consent | null {
  try {
    const value = localStorage.getItem(KEY);
    return value === "granted" || value === "denied" ? value : memory;
  } catch {
    return memory;
  }
}

export function setConsent(value: Consent | null): void {
  memory = value;
  try {
    if (value) localStorage.setItem(KEY, value);
    else localStorage.removeItem(KEY);
  } catch {
    // Kept in memory above.
  }
  listeners.forEach((notify) => notify());
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => listeners.delete(notify);
}

/** Undefined while rendering on the server, where there is no answer to read. */
export function useConsent(): Consent | null | undefined {
  return useSyncExternalStore<Consent | null | undefined>(
    subscribe,
    read,
    () => undefined,
  );
}
