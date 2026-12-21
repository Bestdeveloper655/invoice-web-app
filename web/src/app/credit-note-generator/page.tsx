import { GeneratorPage } from "@/components/GeneratorPage";
import { GENERATORS } from "@/lib/generators";

const { title, description, path } = GENERATORS.credit_note;
export const metadata = { title, description, alternates: { canonical: path } };

export default function CreditNoteGeneratorPage() {
  return <GeneratorPage type="credit_note" />;
}
