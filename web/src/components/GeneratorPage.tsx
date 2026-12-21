import { AdSlot } from "@/components/AdSlot";
import { Editor } from "@/components/Editor";
import { Icon } from "@/components/Icon";
import { GENERATORS } from "@/lib/generators";
import { KINDS } from "@/lib/invoice/documents";
import type { DocumentType } from "@/lib/invoice/types";

const WAYS = [
  {
    icon: "text",
    title: "Describe it",
    body: "Write it the way you would tell a friend: “3 hours of consulting at $150 an hour for Malik Traders, due in 30 days.”",
  },
  {
    icon: "mic",
    title: "Say it",
    body: "Press Speak and talk, in English, Urdu, Arabic and more. Your browser has to support it, as Chrome and Safari do.",
  },
  {
    icon: "upload",
    title: "Upload it",
    body: "Add a photo or PDF of a receipt, a note or an old invoice, and the details are read from it.",
  },
] as const;

/** The editor for one kind of document, with a few words about it. */
export function GeneratorPage({ type }: { type: DocumentType }) {
  const page = GENERATORS[type];
  const name = KINDS[type].label.toLowerCase();
  const article = /^[aeiou]/.test(name) ? "an" : "a";

  return (
    <Editor
      // The home page takes whatever was being worked on; the others ask for a kind.
      startType={type === "invoice" ? undefined : type}
      title={page.title}
      lead={page.lead}
    >
      <article className="mx-auto max-w-[1368px] px-4 pb-16 pt-6 text-[16px] leading-relaxed text-text-muted sm:px-6">
        <section className="mb-12">
          <H2>Let AI fill in the {name}</H2>
          <ul className="grid gap-4 md:grid-cols-3">
            {WAYS.map((way) => (
              <li key={way.title} className="panel p-5">
                <Icon name={way.icon} className="h-6 w-6 text-accent" />
                <h3 className="mt-3 font-semibold text-text">{way.title}</h3>
                <p className="mt-1 text-[15px]">{way.body}</p>
              </li>
            ))}
          </ul>
        </section>

        <div className="max-w-[820px] space-y-10">
          <section>
            <H2>
              How to make {article} {name}
            </H2>
            <ol className="list-decimal space-y-1.5 pl-5">
              {page.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </section>
          <section>
            <H2>
              When to use {article} {name}
            </H2>
            <p>{page.when}</p>
          </section>
        </div>

        <AdSlot placement="editor" className="mt-10" />

        <section className="mt-10">
          <H2>Common questions</H2>
          <dl className="max-w-[820px] space-y-6">
            {page.faq.map(({ q, a }) => (
              <div key={q}>
                <dt className="font-semibold text-text">{q}</dt>
                <dd className="mt-1">{a}</dd>
              </div>
            ))}
          </dl>
        </section>
      </article>
    </Editor>
  );
}

function H2({ children }: { children: React.ReactNode }) {
  return <h2 className="mb-3 text-[23px] font-bold tracking-[-0.01em] text-text">{children}</h2>;
}
