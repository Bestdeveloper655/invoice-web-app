import { PageShell } from "@/components/PageShell";
import { CURRENCIES } from "@/lib/invoice/currencies";
import { LANGUAGES } from "@/lib/invoice/documents";

export const metadata = {
  title: "Help",
  description: "Short answers to the questions that come up most.",
  alternates: { canonical: "/help" },
};

const FAQ = [
  {
    q: "Do I need an account?",
    a: "No. You can fill in an invoice and download the PDF without signing up. An account lets you save invoices, share them with a link, and try the AI features.",
  },
  {
    q: "Where is my invoice saved?",
    a: "Your draft is kept in your browser as you type, so refreshing the page won't lose it, but clearing your browser data will. If you're signed in, Save or Download also stores it in your account.",
  },
  {
    q: "How many invoices can I keep?",
    a: "A free account can open its latest 3 saved invoices. Older ones are stored, not deleted, and Pro opens all of them. You can export everything from Settings on any plan.",
  },
  {
    q: "How do I send an invoice?",
    a: "Save it, then choose Copy link to share a page your client can view and download from. You can also download the PDF and attach it to your own email.",
  },
  {
    q: "Can I make quotes, credit notes or purchase orders?",
    a: "Yes. Choose the document type beside the invoice, or use the links at the bottom of any page. Each has its own numbering. A saved quote can be turned into an invoice, and an invoice into a credit note, without typing anything again.",
  },
  {
    q: "Can my client pay online?",
    a: "Add a payment link from PayPal, Wise, your bank or a similar service, and the invoice shows a Pay online button. The payment goes straight to you and never through us, so mark the invoice as paid once it arrives.",
  },
  {
    q: "Can an invoice be in another language?",
    a: `Yes. Choose from ${LANGUAGES.length} languages for the printed headings, including Urdu and Arabic, which read right to left. What you type is not translated.`,
  },
  {
    q: "Can invoices repeat by themselves?",
    a: "With Pro, open a saved invoice and choose Repeat. A new copy is made every week, month, quarter or year, with the next number and new dates.",
  },
  {
    q: "What can the AI do?",
    a: "Describe the job in plain words, or upload a photo or PDF, and it fills in the invoice for you to check. It can also tidy up a line's description and draft a payment reminder. Free accounts get 3 uses. Always check the figures before you send an invoice.",
  },
  {
    q: "How do I cancel Pro?",
    a: "Open Settings and choose Cancel Pro under Plan. You keep Pro until the end of the time you've paid for, and you aren't charged again. Your invoices stay on your account.",
  },
  {
    q: "How are invoice numbers chosen?",
    a: "With an account, each new invoice follows on from the last number you used. Type your own format once, such as 2026/001, and it carries on from there.",
  },
  {
    q: "Which currencies are supported?",
    a: `${CURRENCIES.length}, including ones with no decimals like JPY and ones with three like KWD. Amounts are formatted correctly for each.`,
  },
  {
    q: "How are tax and discount calculated?",
    a: "The discount applies to the subtotal, then tax is charged on the discounted amount. Both can be a percentage or a flat amount.",
  },
  {
    q: "Can I use my own logo?",
    a: "Yes: PNG or JPG, up to 2 MB. It appears at the top-left of the invoice and in the PDF.",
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
