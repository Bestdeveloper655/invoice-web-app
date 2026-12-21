import Link from "next/link";

import { PageShell } from "@/components/PageShell";
import { SITE_URL } from "@/lib/site";

export const metadata = {
  title: "API for developers",
  description: "Turn invoice data into a PDF from your own software.",
  alternates: { canonical: "/developers" },
};

const EXAMPLE = `curl ${SITE_URL}/api/v1/pdf \\
  -H "Authorization: Bearer YOUR_KEY" \\
  -H "Content-Type: application/json" \\
  -o invoice.pdf \\
  -d '{
    "invoice": {
      "number": "INV-0042",
      "currency": "USD",
      "issue_date": "2027-01-10",
      "due_date": "2027-01-25",
      "sender": { "name": "Acme Studio" },
      "client": { "name": "Malik Traders" },
      "items": [
        { "description": "Website design", "quantity": "2", "rate_minor": 15000 }
      ],
      "tax": { "type": "percent", "value": "17" }
    }
  }'`;

const FIELDS: Array<[string, string]> = [
  ["type", "invoice, quote, credit_note or purchase_order. Invoice if left out."],
  ["number", "Printed as you send it, up to 80 characters."],
  ["currency", "A three-letter code, such as USD or PKR."],
  ["language", "Headings in en, ar, de, es, fr, hi, it, nl, pt, tr, ur or zh."],
  ["issue_date, due_date", "As YYYY-MM-DD."],
  ["sender, client", "name, address, email, phone and tax_number. All optional."],
  ["items", "Up to 200 lines of description, quantity and rate_minor."],
  [
    "tax, discount",
    "type is percent, flat or none. value is the percentage, or the amount in minor units.",
  ],
  ["shipping_minor, amount_paid_minor", "Amounts in minor units."],
  ["notes, terms, payment_terms", "Free text."],
  ["ship_to", "The delivery address, if it differs. Up to 1,000 characters."],
  ["po_number", "The buyer's own reference, up to 80 characters."],
  ["payment_url", "An https link, shown as a Pay online button on an unpaid invoice."],
  ["logo_data_uri", "A PNG or JPEG as a data: address, up to 2 MB."],
];

const ERRORS: Array<[string, string]> = [
  ["401", "The key is missing or wrong."],
  ["403", "The account is not on Pro."],
  ["422", "Something in the JSON isn't valid. The reply says which field."],
  ["429", "More than 60 requests in a minute. Wait and try again."],
];

export default function DevelopersPage() {
  return (
    <PageShell title="API" lead={metadata.description}>
      <article className="panel prose mx-auto max-w-[760px] px-6 py-8 sm:px-10">
        <h2>Get a key</h2>
        <p>
          The API is part of Pro. Create a key in <Link href="/settings">Settings</Link> and
          keep it on your server: anyone who has it can use the API as you.
        </p>

        <h2>Make a PDF</h2>
        <p>
          Send the invoice as JSON. The reply is the PDF. Nothing is saved to your history.
        </p>
        <pre>
          <code>{EXAMPLE}</code>
        </pre>

        <h2>Amounts are whole numbers</h2>
        <p>
          Any field ending in <code>_minor</code> is in the currency&apos;s smallest unit, so
          150.00 USD is <code>15000</code> and 150 JPY is <code>150</code>. Quantities and
          percentages are sent as text, such as <code>&quot;1.5&quot;</code>. Totals are
          always worked out for you: the discount comes off first, then tax is added.
        </p>

        <h2>Invoice fields</h2>
        <table>
          <tbody>
            {FIELDS.map(([name, about]) => (
              <tr key={name}>
                <th scope="row">
                  <code>{name}</code>
                </th>
                <td>{about}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <h2>Page and design</h2>
        <p>
          Next to <code>invoice</code> you can also send <code>page_size</code> (
          <code>A4</code> or <code>Letter</code>) and <code>style</code>, with{" "}
          <code>template</code> (<code>classic</code>, <code>modern</code> or{" "}
          <code>minimal</code>), <code>font</code> (<code>sans</code>, <code>serif</code> or{" "}
          <code>mono</code>) and <code>accent</code>, a colour such as <code>#2563eb</code>.
        </p>

        <h2>Errors</h2>
        <table>
          <tbody>
            {ERRORS.map(([code, about]) => (
              <tr key={code}>
                <th scope="row">{code}</th>
                <td>{about}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </article>
    </PageShell>
  );
}
