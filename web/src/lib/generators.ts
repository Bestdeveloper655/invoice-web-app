import type { DocumentType } from "./invoice/types";

/** The page each kind of document has to itself, and what it says. */
export type Generator = {
  path: string;
  title: string;
  description: string;
  lead: string;
  steps: string[];
  when: string;
  faq: Array<{ q: string; a: string }>;
};

export const GENERATORS: Record<DocumentType, Generator> = {
  invoice: {
    path: "/",
    title: "Free AI Invoice Generator",
    description:
      "Describe the job, say it out loud or upload a receipt, and AI fills in the invoice. Or type it yourself and download the PDF free, with no signup.",
    lead: "Tell AI about the job and it fills in the invoice. Or type it yourself, and download the PDF.",
    steps: [
      "Add your business details and who the invoice is for.",
      "Set the date and when payment is due.",
      "List each item with its quantity and rate. Tax, discounts and the total are worked out for you.",
      "Download the PDF, or save it to send by email or as a link.",
    ],
    when: "Send an invoice when the work is done or the goods are delivered, or earlier if you agreed on a deposit. If the client hasn't said yes to the price, start with a quote and turn it into an invoice later.",
    faq: [
      {
        q: "Is it really free?",
        a: "Yes. You can make and download as many PDFs as you like without an account. The AI needs a free account, which comes with 3 AI invoices to try. Pro includes more.",
      },
      {
        q: "Can I trust what the AI fills in?",
        a: "Treat it as a draft. It tells you when something was hard to read, and you can change every field, so check the names and figures before you send the invoice.",
      },
      {
        q: "Can I add my logo and change the currency?",
        a: "Yes. Add a PNG or JPG logo at the top of the invoice. The currency is beside it, and the printed language and paper size are under More options.",
      },
      {
        q: "Can my client pay online?",
        a: "Yes. Choose Payment link under the terms and paste one from PayPal, Wise, your bank or a similar service, and the invoice shows a Pay online button.",
      },
    ],
  },
  quote: {
    path: "/quote-generator",
    title: "Free AI Quote Generator",
    description:
      "Write a price quote and download it as a PDF. Turn it into an invoice when your client says yes. Free, no signup.",
    lead: "Tell AI about the job and it fills in the quote. Or type it yourself, and download the PDF.",
    steps: [
      "Add your details and who the quote is for.",
      "Set how long the price is good for.",
      "List what is included, with quantities and rates.",
      "Download the PDF, or save it to send by email or as a link.",
    ],
    when: "Send a quote before any work begins, so that both sides agree on the price and what it covers. It asks for a decision, not for payment.",
    faq: [
      {
        q: "Is a quote a bill?",
        a: "No. A quote offers a price. Send an invoice once the work is agreed or finished.",
      },
      {
        q: "Can I turn a quote into an invoice?",
        a: "Yes. Save the quote to a free account, then choose Turn into invoice. Nothing has to be typed again.",
      },
    ],
  },
  credit_note: {
    path: "/credit-note-generator",
    title: "Free AI Credit Note Generator",
    description:
      "Correct or refund an invoice with a credit note, and download it as a PDF. Free, no signup.",
    lead: "Tell AI what to credit and it fills in the credit note. Or type it yourself, and download the PDF.",
    steps: [
      "Add your details and your client's.",
      "Give the credit note a number, and mention the original invoice in the notes.",
      "List the items or amounts being credited.",
      "Download the PDF, or save it to send by email or as a link.",
    ],
    when: "Use a credit note when an invoice you have already sent was too high, or goods were returned. It keeps the original on record rather than deleting it.",
    faq: [
      {
        q: "Can I make one from an invoice?",
        a: "Yes. Open a saved invoice and choose Make credit note. The details are carried over.",
      },
    ],
  },
  purchase_order: {
    path: "/purchase-order-generator",
    title: "Free AI Purchase Order Generator",
    description:
      "Order goods or services with a clear purchase order, and download it as a PDF. Free, no signup.",
    lead: "Tell AI what you are ordering and it fills in the order. Or type it yourself, and download the PDF.",
    steps: [
      "Add your business details and the supplier's.",
      "Set the delivery date, and where the goods should go.",
      "List what you are ordering, with quantities and agreed prices.",
      "Download the PDF, or save it to send by email or as a link.",
    ],
    when: "Send a purchase order before a supplier starts work or ships anything. Its number then appears on their invoice, so you can match the two.",
    faq: [
      {
        q: "How is it different from an invoice?",
        a: "The buyer sends a purchase order to ask for goods. The seller sends an invoice to be paid for them.",
      },
    ],
  },
};
