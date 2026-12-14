import { PageShell } from "@/components/PageShell";
import { Pricing } from "@/components/Pricing";

export const metadata = {
  title: "Pricing",
  description: "Making invoices is free. Pro removes the limits.",
  alternates: { canonical: "/pricing" },
};

export default function PricingPage() {
  return (
    <PageShell title="Pricing" lead={metadata.description}>
      <Pricing />
    </PageShell>
  );
}
