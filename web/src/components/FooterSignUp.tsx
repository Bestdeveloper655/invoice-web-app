"use client";

import Link from "next/link";

import { useAuth } from "./AuthProvider";

/** One more way in, for anyone who doesn't have an account yet. */
export function FooterSignUp() {
  const { user, loading } = useAuth();
  if (loading || user) return null;
  return (
    <div>
      <h2 className="mb-2 text-[15px] font-semibold">Get started free</h2>
      <p className="mb-4 max-w-[280px] text-[13px] leading-relaxed text-text-muted">
        Create an account to save your invoices, share them with a link, and try the AI
        features.
      </p>
      <Link href="/signup" className="btn btn-neon">
        Sign up free
      </Link>
    </div>
  );
}
