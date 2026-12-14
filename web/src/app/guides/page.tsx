import Link from "next/link";

import { PageShell } from "@/components/PageShell";
import { listGuides } from "@/lib/guides";

export const metadata = {
  title: "Invoicing guides",
  description: "Plain answers to common questions about invoicing and getting paid.",
  alternates: { canonical: "/guides" },
};

export default async function GuidesPage() {
  const guides = await listGuides();
  return (
    <PageShell title="Guides" lead={metadata.description}>
      <ul className="panel mx-auto max-w-[720px] divide-y divide-border">
        {guides.map((guide) => (
          <li key={guide.slug}>
            <Link href={`/guides/${guide.slug}`} className="block p-5 hover:underline">
              <span className="block text-[15.5px] font-semibold">{guide.title}</span>
              <span className="mt-1 block text-[13.5px] text-text-muted">
                {guide.description}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </PageShell>
  );
}
