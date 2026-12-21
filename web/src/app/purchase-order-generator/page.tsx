import { GeneratorPage } from "@/components/GeneratorPage";
import { GENERATORS } from "@/lib/generators";

const { title, description, path } = GENERATORS.purchase_order;
export const metadata = { title, description, alternates: { canonical: path } };

export default function PurchaseOrderGeneratorPage() {
  return <GeneratorPage type="purchase_order" />;
}
