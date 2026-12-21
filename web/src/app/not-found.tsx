import Link from "next/link";

import { PageShell } from "@/components/PageShell";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <PageShell
      title="Not found"
      lead="This page doesn't exist, or the link to it has stopped working. If someone sent you an invoice, ask them for a new link."
    >
      <div className="text-center">
        <Link href="/" className="btn btn-primary">
          Go to the home page
        </Link>
      </div>
    </PageShell>
  );
}
