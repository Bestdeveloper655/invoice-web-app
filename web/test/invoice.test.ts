/**
 * The client-side money rules. Run with `npm test`.
 *
 * Uses Node's own test runner, which strips the types itself.
 */
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

// The app's imports have no extension, which its bundler allows and Node doesn't.
registerHooks({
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
const { blankInvoice, withCurrency } = await import("../src/lib/invoice/defaults.ts");
const { toWireInvoice } = await import("../src/lib/invoice/types.ts");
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
