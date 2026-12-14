import { formatAmount, lineAmount, normalizeDecimal } from "@/lib/invoice/money";
import { onAccent, type Style } from "@/lib/invoice/style";
import type { Invoice, LineItem, Party, Totals } from "@/lib/invoice/types";
import "@/styles/invoice.css";

/**
 * The invoice, as it will print.
 *
 * The markup mirrors api/app/templates/invoice.html line for line, and both
 * use the same stylesheet, so the two can't drift in appearance. Change the
 * markup here and it has to change there.
 */
export function InvoiceDocument({
  invoice,
  totals,
  style,
  branded,
}: {
  invoice: Omit<Invoice, "items"> & { items: Array<Omit<LineItem, "id">> };
  totals: Totals;
  style: Style;
  branded: boolean;
}) {
  const { currency } = invoice;
  const money = (minor: number) => formatAmount(minor, currency);
  const total = (minor: number) => `${currency} ${money(minor)}`;

  return (
    <div className="sheet">
      <article
        className={`inv tpl-${style.template} font-${style.font}`}
        style={
          {
            "--accent": style.accent,
            "--on-accent": onAccent(style.accent),
          } as React.CSSProperties
        }
      >
        <header className="head">
          <div className="head-main">
            {invoice.logo_data_uri && (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img className="logo" src={invoice.logo_data_uri} alt="" />
            )}
            <h1>Invoice</h1>
          </div>
          <div className="meta">
            <div>
              <strong>{invoice.number}</strong>
            </div>
            {invoice.issue_date && <div>Issued {invoice.issue_date}</div>}
            {invoice.due_date && <div>Due {invoice.due_date}</div>}
            {invoice.payment_terms && <div>{invoice.payment_terms}</div>}
          </div>
        </header>

        <div className="parties">
          <PartyBlock label="From" party={invoice.sender} />
          <PartyBlock label="Bill to" party={invoice.client} />
        </div>

        <table className="items">
          <thead>
            <tr>
              <th style={{ width: "52%" }}>Description</th>
              <th className="num">Qty</th>
              <th className="num">Rate</th>
              <th className="num">Amount</th>
            </tr>
          </thead>
          <tbody>
            {invoice.items.map((item, i) => (
              <tr key={i}>
                <td dir="auto">{item.description}</td>
                <td className="num">{trimQuantity(item.quantity)}</td>
                <td className="num">{money(item.rate_minor)}</td>
                <td className="num">
                  {money(lineAmount(item.quantity, item.rate_minor))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <table className="totals">
          <tbody>
            <Row label="Subtotal" value={money(totals.subtotal_minor)} />
            {totals.discount_minor !== 0 && (
              <Row
                label={`Discount${percentSuffix(invoice.discount)}`}
                value={`-${money(totals.discount_minor)}`}
              />
            )}
            {totals.tax_minor !== 0 && (
              <Row
                label={`Tax${percentSuffix(invoice.tax)}`}
                value={money(totals.tax_minor)}
              />
            )}
            {totals.shipping_minor !== 0 && (
              <Row label="Shipping" value={money(totals.shipping_minor)} />
            )}
            <Row label="Total" value={total(totals.total_minor)} className="grand" />
            {totals.amount_paid_minor !== 0 && (
              <Row label="Amount paid" value={`-${money(totals.amount_paid_minor)}`} />
            )}
            <Row
              label="Balance due"
              value={total(totals.balance_due_minor)}
              className="due"
            />
          </tbody>
        </table>

        {(invoice.notes || invoice.terms) && (
          <footer className="foot">
            {invoice.notes && <FooterBlock label="Notes" text={invoice.notes} />}
            {invoice.terms && <FooterBlock label="Terms" text={invoice.terms} />}
          </footer>
        )}

        {branded && <div className="made-with">Made with AI Invoice Generator</div>}
      </article>
    </div>
  );
}

function PartyBlock({ label, party }: { label: string; party: Party }) {
  const lines = [party.address, party.email, party.phone, party.tax_number]
    .filter(Boolean)
    .join("\n");
  return (
    <section className="party">
      <div className="label">{label}</div>
      <strong dir="auto">{party.name}</strong>
      <p dir="auto">{lines}</p>
    </section>
  );
}

function Row({
  label,
  value,
  className,
}: {
  label: string;
  value: string;
  className?: string;
}) {
  return (
    <tr className={className}>
      <td>{label}</td>
      <td className="num">{value}</td>
    </tr>
  );
}

function FooterBlock({ label, text }: { label: string; text: string }) {
  return (
    <section>
      <div className="label">{label}</div>
      <p dir="auto">{text}</p>
    </section>
  );
}

/** "17" -> " (17%)", matching the template. */
function percentSuffix(adjustment: Invoice["tax"]): string {
  return adjustment.type === "percent" ? ` (${trimQuantity(adjustment.value)}%)` : "";
}

/** 3.00 -> "3", 1.50 -> "1.5" — matches the renderer's `_quantity`. */
function trimQuantity(value: string): string {
  const text = normalizeDecimal(value);
  return text.includes(".") ? text.replace(/\.?0+$/, "") : text;
}
