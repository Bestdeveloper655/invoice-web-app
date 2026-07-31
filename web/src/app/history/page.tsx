"use client";

import Link from "next/link";

import { useAuth } from "@/components/AuthProvider";
import { PageShell } from "@/components/PageShell";

export default function HistoryPage() {
  const { user, loading } = useAuth();

  return (
    <PageShell
      title="History"
      lead="Every invoice you create, saved to your account and ready to reopen, edit, or download again."
    >
      <div className="panel mx-auto max-w-[560px] p-10 text-center">
        {loading ? (
          <p className="text-[14px] text-text-muted">Loading…</p>
        ) : user ? (
          /* Signed in, but invoices are not persisted yet — that lands in the
             next phase. Say so plainly rather than showing an empty list, which
             would read as a bug. */
          <>
            <p className="text-[14px] text-text-muted">
              No saved invoices yet. Saving them to your account is coming next —
              for now, download each one as you finish it.
            </p>
            <Link href="/" className="btn btn-neon mt-5 inline-flex">
              Create an invoice
            </Link>
          </>
        ) : (
          <>
            <p className="text-[14px] text-text-muted">
              History needs an account. Sign up and your invoices will appear here.
            </p>
            <Link href="/signup" className="btn btn-neon mt-5 inline-flex">
              Create a free account
            </Link>
          </>
        )}
      </div>
    </PageShell>
  );
}
