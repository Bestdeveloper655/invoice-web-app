import Link from "next/link";

import { PageShell } from "@/components/PageShell";

export const metadata = { title: "Invoice history — AI Invoice Generator" };

export default function HistoryPage() {
  return (
    <PageShell
      title="History"
      lead="Every invoice you create, saved to your account and ready to reopen, edit, or download again."
    >
      <div className="panel mx-auto max-w-[560px] p-10 text-center">
        <p className="text-[14px] text-text-muted">
          History needs an account. Sign up and your invoices will appear here.
        </p>
        <Link
          href="/signup"
          className="btn btn-neon mt-5 inline-flex"
        >
          Create a free account
        </Link>
      </div>
    </PageShell>
  );
}
