/**
 * The client-side money rules. Run with `npm test`.
 *
 * Uses Node's own test runner, which strips the types itself.
 */
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

// The app's imports have no extension, which its bundler allows and Node doesn't.
// Node also wants JSON imports marked as such.
registerHooks({
  load(url, context, next) {
    return url.endsWith(".json")
      ? next(url, { ...context, importAttributes: { type: "json" } })
      : next(url, context);
  },
  resolve(specifier, context, next) {
    try {
      return next(specifier, context);
    } catch (err) {
      if (!specifier.startsWith(".")) throw err;
      return next(`${specifier}.ts`, context);
    }
  },
});

const money = await import("../src/lib/invoice/money.ts");
const { computeTotals } = await import("../src/lib/invoice/totals.ts");
const { addDays, blankInvoice, dueFromTerms, localDate, withCurrency } = await import("../src/lib/invoice/defaults.ts");
const { toWireInvoice } = await import("../src/lib/invoice/types.ts");
const { CURRENCIES, currencyFor, currencySymbol } = await import("../src/lib/invoice/currencies.ts");
const { KINDS, labels, LANGUAGES, paymentHost } = await import(
  "../src/lib/invoice/documents.ts"
);
const { privateUrl } = await import("../src/lib/privateUrl.ts");
const { onAccent } = await import("../src/lib/invoice/style.ts");

test("typed amounts are read the way they were meant", () => {
  const cases: Array<[string, string]> = [
    ["150", "150"],
    ["99.99", "99.99"],
    ["99,99", "99.99"],
    ["1,500", "1500"],
    ["1,234.56", "1234.56"],
    ["1.234,56", "1234.56"],
    ["1,234,567", "1234567"],
    [" 1 000 ", "1000"],
    ["007", "7"],
    [".5", "0.5"],
    ["5.", "5"],
    ["-2.5", "-2.5"],
    ["-0", "0"],
    ["", "0"],
    ["-", "0"],
    ["abc", "0"],
    ["1.2.3", "0"],
    ["0.123456789", "0.12345678"],
  ];
  for (const [typed, meant] of cases) {
    assert.equal(money.normalizeDecimal(typed), meant, `typed ${JSON.stringify(typed)}`);
  }
});

test("minor units follow the currency", () => {
  assert.equal(money.toMinor("150", "USD"), 15000);
  assert.equal(money.toMinor("150", "JPY"), 150);
  assert.equal(money.toMinor("1.5", "KWD"), 1500);
  assert.equal(money.toMinor("1.005", "USD"), 101);
  assert.equal(money.formatAmount(-150000, "USD"), "-1,500.00");
});

test("tax is charged after the discount, rounding half up", () => {
  const totals = computeTotals({
    ...blankInvoice(),
    items: [{ id: "a", description: "", quantity: "3", rate_minor: 3333 }],
    discount: { type: "percent", value: "10" },
    tax: { type: "percent", value: "17" },
    shipping_minor: 500,
    amount_paid_minor: 1000,
  });
  // 99.99 - 10.00 = 89.99; 17% of that is 15.2983
  assert.deepEqual(totals, {
    subtotal_minor: 9999,
    discount_minor: 1000,
    tax_minor: 1530,
    shipping_minor: 500,
    total_minor: 11029,
    amount_paid_minor: 1000,
    balance_due_minor: 10029,
  });
});

test("changing currency keeps the amounts people see", () => {
  const usd = {
    ...blankInvoice(),
    currency: "USD",
    items: [{ id: "a", description: "", quantity: "1", rate_minor: 15000 }],
    discount: { type: "flat" as const, value: "500" },
    tax: { type: "percent" as const, value: "17" },
  };
  const jpy = withCurrency(usd, "JPY");
  assert.equal(jpy.items[0].rate_minor, 150);
  assert.equal(jpy.discount.value, "5");
  assert.equal(jpy.tax.value, "17");
  assert.equal(withCurrency(jpy, "USD").items[0].rate_minor, 15000);
});

test("cleared fields are sent as zero and row ids are not sent", () => {
  const wire = toWireInvoice({
    ...blankInvoice(),
    items: [{ id: "a", description: "x", quantity: "", rate_minor: 100 }],
    tax: { type: "percent", value: "" },
  });
  assert.deepEqual(wire.items, [{ description: "x", quantity: "0", rate_minor: 100 }]);
  assert.equal(wire.tax.value, "0");
});

test("new invoices are dated by the local calendar", () => {
  const now = new Date();
  const [y, m, d] = blankInvoice().issue_date!.split("-").map(Number);
  assert.deepEqual([y, m, d], [now.getFullYear(), now.getMonth() + 1, now.getDate()]);
});

test("text on the accent colour stays readable", () => {
  assert.equal(onAccent("#ffffff"), "#111113");
  assert.equal(onAccent("#111113"), "#ffffff");
});

test("currencies are unique and cover each region once", () => {
  const codes = CURRENCIES.map((c) => c.code);
  assert.equal(new Set(codes).size, codes.length);
  const regions = CURRENCIES.flatMap((c) => c.regions?.split(" ") ?? []);
  assert.equal(new Set(regions).size, regions.length);
  for (const { code } of CURRENCIES) {
    // The browser's own data is the check on decimal places. A few differ
    // because it follows everyday use where ISO 4217 keeps two decimals.
    const everyday = new Intl.NumberFormat("en", { style: "currency", currency: code });
    const digits = everyday.resolvedOptions().maximumFractionDigits;
    if (digits !== 0) assert.equal(money.exponent(code), digits, code);
  }
});

test("a visitor's currency is guessed from their locale", () => {
  assert.equal(currencyFor("en-PK"), "PKR");
  assert.equal(currencyFor("de"), "EUR");
  assert.equal(currencyFor("fr-CI"), "XOF");
  assert.equal(currencyFor("en-US"), "USD");
  assert.equal(currencyFor("not a locale"), "USD");
});

test("each document type has its words in every language", () => {
  for (const { code } of LANGUAGES) {
    for (const type of Object.keys(KINDS) as Array<keyof typeof KINDS>) {
      const words = labels(code, type);
      assert.ok(words.title && words.party, `${code} ${type}`);
    }
  }
  assert.equal(labels("en", "quote").date, "Valid until");
  assert.equal(labels("en", "credit_note").date, null);
  assert.equal(labels("ur", "invoice").dir, "rtl");
});

test("only real https links become a payment button", () => {
  assert.equal(paymentHost(" https://paypal.me/acme "), "paypal.me");
  for (const bad of [
    "",
    "paypal.me/acme",
    "http://paypal.me",
    "javascript:alert(1)",
    "https://paypal.com@evil.example",
    "https://localhost",
  ]) {
    assert.equal(paymentHost(bad), null, bad);
  }
});

test("a month from the 31st lands on the last day, not past it", () => {
  const RealDate = Date;
  // @ts-expect-error -- a fixed "today" for this test only
  globalThis.Date = class extends RealDate {
    constructor(...args: []) {
      if (args.length) super(...args);
      else super(2027, 0, 31, 12);
    }
  };
  try {
    assert.equal(localDate({ months: 1 }), "2027-02-28");
    assert.equal(localDate({ days: 1 }), "2027-02-01");
  } finally {
    globalThis.Date = RealDate;
  }
});

test("days to pay are added across months, years and clock changes", () => {
  assert.equal(addDays("2026-12-14", 30), "2027-01-13");
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
  assert.equal(addDays("2027-03-27", 2), "2027-03-29");
  assert.equal(addDays("2027-01-10", 0), "2027-01-10");
});

test("addresses sent to other services never carry a key", () => {
  const host = "https://x.example";
  assert.equal(privateUrl(`${host}/i/abc-123`), `${host}/i/[token]`);
  assert.equal(privateUrl(`${host}/api/share/abc/pdf`), `${host}/api/share/[token]/pdf`);
  assert.equal(privateUrl(`${host}/reset-password?token=s3cret`), `${host}/reset-password`);
  assert.equal(privateUrl(`${host}/join?token=s3cret#x`), `${host}/join`);
  assert.equal(privateUrl(`${host}/guides/invoice-vs-receipt`), `${host}/guides/invoice-vs-receipt`);
});

test("the symbol beside an amount follows the currency", () => {
  assert.equal(currencySymbol("USD"), "$");
  assert.equal(currencySymbol("EUR"), "€");
  assert.equal(currencySymbol("CHF"), "CHF");
  assert.equal(currencySymbol("not a code"), "not a code");
});

test("ordinary payment terms set the due date, and other wording leaves it alone", () => {
  assert.equal(dueFromTerms("Net 30", "2026-12-21"), "2027-01-20");
  assert.equal(dueFromTerms(" net 7 days ", "2026-12-21"), "2026-12-28");
  assert.equal(dueFromTerms("Due on receipt", "2026-12-21"), "2026-12-21");
  assert.equal(dueFromTerms("Half now, half later", "2026-12-21"), null);
  assert.equal(dueFromTerms("Net", "2026-12-21"), null);
  assert.equal(dueFromTerms("Net 30", null), null);
});
