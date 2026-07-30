import { PageShell } from "@/components/PageShell";

export const metadata = { title: "Help — AI Invoice Generator" };

const FAQ = [
  {
    q: "Do I need an account?",
    a: "No. You can fill in an invoice and download the PDF without signing up. An account only adds history, saved clients, and the AI features.",
  },
  {
    q: "Where is my invoice saved?",
    a: "In your browser, as you type. Refreshing the page will not lose your work, but clearing site data will. Sign up if you want it kept properly.",
  },
  {
    q: "Which currencies are supported?",
    a: "Around 105, including zero-decimal ones like JPY and three-decimal ones like KWD. Amounts are formatted correctly for each.",
  },
  {
    q: "How are tax and discount calculated?",
    a: "The discount applies to the subtotal, then tax is charged on the discounted amount. Both can be a percentage or a flat amount.",
  },
  {
    q: "Can I use my own logo?",
    a: "Yes — PNG or JPG, up to 2 MB. It appears at the top-left of the invoice and in the PDF.",
  },
];

export default function HelpPage() {
  return (
    <PageShell title="Help" lead="Short answers to the questions that come up most.">
      <dl className="mx-auto max-w-[680px] divide-y divide-border">
        {FAQ.map((item) => (
          <div key={item.q} className="py-6">
            <dt className="text-[15px] font-semibold text-text">{item.q}</dt>
            <dd className="mt-2 text-[14px] leading-relaxed text-text-muted">
              {item.a}
            </dd>
          </div>
        ))}
      </dl>
    </PageShell>
  );
}
