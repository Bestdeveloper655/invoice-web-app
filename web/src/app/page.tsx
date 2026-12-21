import { GeneratorPage } from "@/components/GeneratorPage";
import { GENERATORS } from "@/lib/generators";

export const metadata = {
  description: GENERATORS.invoice.description,
  alternates: { canonical: "/" },
};

export default function Home() {
  return <GeneratorPage type="invoice" />;
}
