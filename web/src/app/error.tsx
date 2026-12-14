"use client";

import { useEffect } from "react";

import { report } from "@/lib/monitoring";

/** Anything that throws while rendering a page. */
export default function ErrorPage({
  error,
  reset,
}: {
  error: Error;
  reset: () => void;
}) {
  useEffect(() => report(error), [error]);

  return (
    <main className="mx-auto max-w-[480px] px-6 py-24 text-center">
      <h1 className="display text-[28px] font-extrabold">Something went wrong</h1>
      <p className="mb-6 mt-3 text-[14px] text-text-muted">
        This page couldn&apos;t load. Your draft is still saved in this browser.
      </p>
      <button type="button" onClick={reset} className="btn btn-neon">
        Try again
      </button>
    </main>
  );
}
