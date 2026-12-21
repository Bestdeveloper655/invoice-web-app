import { AdSlot } from "@/components/AdSlot";
import { History } from "@/components/History";
import { PageShell } from "@/components/PageShell";

export const metadata = { title: "Invoice history", robots: { index: false } };

export default function HistoryPage() {
  return (
    <PageShell title="History" lead="Your saved invoices. Reopen, send, or copy any of them.">
      <History />
      <AdSlot placement="history" className="mx-auto mt-6 max-w-[1080px]" />
    </PageShell>
  );
}
