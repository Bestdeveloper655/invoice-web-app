import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AdSlot } from "@/components/AdSlot";
import { PageShell } from "@/components/PageShell";
import { findGuide, listGuides } from "@/lib/guides";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;

export async function generateStaticParams() {
  return (await listGuides()).map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const guide = await findGuide((await params).slug);
  if (!guide) return {};
  return {
    title: guide.title,
    description: guide.description,
    alternates: { canonical: `/guides/${guide.slug}` },
  };
}

export default async function GuidePage({ params }: Props) {
  const guide = await findGuide((await params).slug);
  if (!guide) notFound();

  return (
    <PageShell title={guide.title} lead={guide.description}>
      <article className="panel mx-auto max-w-[720px] px-6 py-8 sm:px-10">
        <div className="prose" dangerouslySetInnerHTML={{ __html: guide.html }} />
        <p className="mt-8 border-t border-border pt-6">
          <Link href="/" className="btn btn-primary">
            Create an invoice
          </Link>
        </p>
      </article>
      <AdSlot placement="guide" className="mx-auto mt-6 max-w-[720px]" />
    </PageShell>
  );
}
