import { Clients } from "@/components/Clients";
import { PageShell } from "@/components/PageShell";

export const metadata = { title: "Clients", robots: { index: false } };

export default function ClientsPage() {
  return (
    <PageShell title="Clients" lead="Saved details you can drop into any invoice.">
      <Clients />
    </PageShell>
  );
}
