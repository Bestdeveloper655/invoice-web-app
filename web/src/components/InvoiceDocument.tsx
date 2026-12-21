import { labels, paymentHost } from "@/lib/invoice/documents";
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
  const w = labels(invoice.language, invoice.type);
  const money = (minor: number) => formatAmount(minor, currency);
  const total = (minor: number) => `${currency} ${money(minor)}`;
  const isInvoice = invoice.type === "invoice";
  const payHost = paymentHost(invoice.payment_url);

  return (
    <div className="sheet">
      <article
        className={`inv tpl-${style.template} font-${style.font}`}
        lang={invoice.language}
        dir={w.dir}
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
            <h1>{w.title}</h1>
          </div>
          <div className="meta">
            <div>
              <strong>
                <bdi>{invoice.number}</bdi>
              </strong>
            </div>
            {invoice.issue_date && (
              <div>
                {w.issued} <Num>{invoice.issue_date}</Num>
              </div>
            )}
            {invoice.due_date && w.date && (
              <div>
                {w.date} <Num>{invoice.due_date}</Num>
              </div>
            )}
            {invoice.payment_terms && (
              <div>
                <bdi>{invoice.payment_terms}</bdi>
              </div>
            )}
            {invoice.po_number && (
              <div>
                {w.po_number} <bdi>{invoice.po_number}</bdi>
              </div>
            )}
          </div>
        </header>

        <div className="parties">
          <PartyBlock label={w.from} party={invoice.sender} />
          <PartyBlock label={w.party} party={invoice.client} />
          {invoice.ship_to && (
            <section className="party">
              <div className="label">{w.ship_to}</div>
              <p>
                <bdi>{invoice.ship_to}</bdi>
              </p>
            </section>
          )}
        </div>

        <table className="items">
          <thead>
            <tr>
              <th style={{ width: "52%" }}>{w.description}</th>
              <th className="num">{w.qty}</th>
              <th className="num">{w.rate}</th>
              <th className="num">{w.amount}</th>
            </tr>
          </thead>
          <tbody>
            {invoice.items.map((item, i) => (
              <tr key={i}>
                <td>
                  <bdi>{item.description}</bdi>
                </td>
                <td className="num">
                  <Num>{trimQuantity(item.quantity)}</Num>
                </td>
                <td className="num">
                  <Num>{money(item.rate_minor)}</Num>
                </td>
                <td className="num">
                  <Num>{money(lineAmount(item.quantity, item.rate_minor))}</Num>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <table className="totals">
          <tbody>
            <Row label={w.subtotal} value={money(totals.subtotal_minor)} />
            {totals.discount_minor !== 0 && (
              <Row
                label={w.discount}
                rate={percent(invoice.discount)}
                value={`-${money(totals.discount_minor)}`}
              />
            )}
            {totals.tax_minor !== 0 && (
              <Row
                label={w.tax}
                rate={percent(invoice.tax)}
                value={money(totals.tax_minor)}
              />
            )}
            {totals.shipping_minor !== 0 && (
              <Row label={w.shipping} value={money(totals.shipping_minor)} />
            )}
            {isInvoice ? (
              <>
                <Row label={w.total} value={total(totals.total_minor)} className="grand" />
                {totals.amount_paid_minor !== 0 && (
                  <Row
                    label={w.amount_paid}
                    value={`-${money(totals.amount_paid_minor)}`}
                  />
                )}
                <Row
                  label={w.balance_due}
                  value={total(totals.balance_due_minor)}
                  className="due"
                />
              </>
            ) : (
              <Row label={w.total} value={total(totals.total_minor)} className="due" />
            )}
          </tbody>
        </table>

        {isInvoice && payHost && totals.balance_due_minor > 0 && (
          <div className="pay">
            <a
              href={invoice.payment_url.trim()}
              target="_blank"
              rel="noopener noreferrer nofollow"
            >
              {w.pay_online}
            </a>{" "}
            <Num>{payHost}</Num>
          </div>
        )}

        {(invoice.notes || invoice.terms) && (
          <footer className="foot">
            {invoice.notes && <FooterBlock label={w.notes} text={invoice.notes} />}
            {invoice.terms && <FooterBlock label={w.terms} text={invoice.terms} />}
          </footer>
        )}

        {branded && (
          <div className="made-with" dir="ltr">
            Made with InvoiceKite
          </div>
        )}
      </article>
    </div>
  );
}

/** A figure, kept left-to-right inside a right-to-left document. */
function Num({ children }: { children: string }) {
  return <bdi dir="ltr">{children}</bdi>;
}

function PartyBlock({ label, party }: { label: string; party: Party }) {
  const lines = [party.address, party.email, party.phone, party.tax_number]
    .filter(Boolean)
    .join("\n");
  return (
    <section className="party">
      <div className="label">{label}</div>
      <strong>
        <bdi>{party.name}</bdi>
      </strong>
      <p>
        <bdi>{lines}</bdi>
      </p>
    </section>
  );
}

function Row({
  label,
  rate,
  value,
  className,
}: {
  label: string;
  rate?: string | null;
  value: string;
  className?: string;
}) {
  return (
    <tr className={className}>
      <td>
        {label}
        {rate && (
          <>
            {" "}
            <Num>{rate}</Num>
          </>
        )}
      </td>
      <td className="num">
        <Num>{value}</Num>
      </td>
    </tr>
  );
}

function FooterBlock({ label, text }: { label: string; text: string }) {
  return (
    <section>
      <div className="label">{label}</div>
      <p>
        <bdi>{text}</bdi>
      </p>
    </section>
  );
}

/** "17" -> "(17%)", matching the template. */
function percent(adjustment: Invoice["tax"]): string | null {
  return adjustment.type === "percent" ? `(${trimQuantity(adjustment.value)}%)` : null;
}

/** 3.00 -> "3", 1.50 -> "1.5" — matches the renderer's `_quantity`. */
function trimQuantity(value: string): string {
  const text = normalizeDecimal(value);
  return text.includes(".") ? text.replace(/\.?0+$/, "") : text;
}
