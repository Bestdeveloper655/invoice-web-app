import { PageShell } from "@/components/PageShell";
import { Recurring } from "@/components/Recurring";

export const metadata = { title: "Recurring invoices", robots: { index: false } };

export default function RecurringPage() {
  return (
    <PageShell title="Recurring" lead="Invoices that are made for you on a schedule.">
      <Recurring />
    </PageShell>
  );
}
