/**
 * Money handling — mirrors api/app/services/money.py.
 *
 * Amounts are integers in minor units. Percentages and quantities arrive as
 * decimal strings and are evaluated with BigInt, not floats: `0.1 + 0.2` style
 * drift on a customer's invoice total is the one bug this product cannot ship.
 */

/** Currencies that don't have two decimal places. Mirrors the API's list. */
const NO_DECIMALS =
  "BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX VND VUV XAF XOF XPF".split(" ");
const THREE_DECIMALS = "BHD IQD JOD KWD LYD OMR TND".split(" ");

export function exponent(currency: string): number {
  const code = currency.toUpperCase();
  return NO_DECIMALS.includes(code) ? 0 : THREE_DECIMALS.includes(code) ? 3 : 2;
}

type Decimal = { value: bigint; scale: number };

/** Decimal places kept from typed input. Matches the API and database. */
const MAX_SCALE = 8;

/**
 * Turn whatever was typed into a plain decimal string: "1,250.50" -> "1250.50".
 *
 * Commas are ambiguous, and dropping them all turns a European "99,99" into
 * 9,999. When both marks appear, the last one is the decimal mark. A lone comma
 * followed by one or two digits is a decimal comma; anything else is grouping.
 * Anything unparseable reads as zero, and an empty field is zero too, so what
 * the preview shows is always what the API is sent.
 */
export function normalizeDecimal(input: string): string {
  let text = (input ?? "").replace(/\s/g, "");
  const comma = text.lastIndexOf(",");
  const dot = text.lastIndexOf(".");

  if (comma >= 0 && dot >= 0) {
    text =
      comma > dot
        ? text.replace(/\./g, "").replace(",", ".")
        : text.replace(/,/g, "");
  } else if (/^-?\d*,\d{1,2}$/.test(text)) {
    text = text.replace(",", ".");
  } else {
    text = text.replace(/,/g, "");
  }

  const match = text.match(/^(-?)(\d*)(?:\.(\d*))?$/);
  if (!match || !(match[2] || match[3])) return "0";

  const whole = (match[2] || "0").replace(/^0+(?=\d)/, "");
  const fraction = (match[3] ?? "").slice(0, MAX_SCALE);
  const digits = fraction ? `${whole}.${fraction}` : whole;
  return match[1] && /[1-9]/.test(digits) ? `-${digits}` : digits;
}

/** Parse a user-typed decimal string. Anything unparseable reads as zero. */
export function parseDecimal(input: string): Decimal {
  const text = normalizeDecimal(input);
  const negative = text.startsWith("-");
  const [whole, fraction = ""] = text.replace(/^-/, "").split(".");
  const value = BigInt(`${whole}${fraction}`) * (negative ? -1n : 1n);
  return { value, scale: fraction.length };
}

/** Divide with ties rounded away from zero, matching Python's ROUND_HALF_UP. */
function divideHalfUp(numerator: bigint, denominator: bigint): number {
  if (denominator === 0n) return 0;
  const negative = numerator < 0n !== denominator < 0n;
  const n = numerator < 0n ? -numerator : numerator;
  const d = denominator < 0n ? -denominator : denominator;

  let quotient = n / d;
  if ((n % d) * 2n >= d) quotient += 1n;

  return Number(negative ? -quotient : quotient);
}

/** A decimal string of major units -> integer minor units. */
export function toMinor(amount: string, currency: string): number {
  const dec = parseDecimal(amount);
  const scaleUp = 10n ** BigInt(exponent(currency));
  return divideHalfUp(dec.value * scaleUp, 10n ** BigInt(dec.scale));
}

/** Integer minor units -> a decimal string suitable for an input field. */
export function toMajorString(minor: number, currency: string): string {
  const exp = exponent(currency);
  if (exp === 0) return String(minor);
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(minor);
  const divisor = 10 ** exp;
  const whole = Math.floor(abs / divisor);
  const frac = abs % divisor;
  return `${sign}${whole}.${String(frac).padStart(exp, "0")}`;
}

/** Integer minor units -> a display string, e.g. 150000 PKR -> "1,500.00". */
export function formatAmount(minor: number, currency: string): string {
  const exp = exponent(currency);
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(minor);

  if (exp === 0) return `${sign}${abs.toLocaleString("en-US")}`;

  const divisor = 10 ** exp;
  const whole = Math.floor(abs / divisor);
  const frac = abs % divisor;
  return `${sign}${whole.toLocaleString("en-US")}.${String(frac).padStart(exp, "0")}`;
}

/** A percentage of a minor-unit amount, rounded half-up. */
export function applyPercent(baseMinor: number, percent: string): number {
  const pct = parseDecimal(percent);
  const denominator = 100n * 10n ** BigInt(pct.scale);
  return divideHalfUp(BigInt(baseMinor) * pct.value, denominator);
}

/** quantity (decimal string) x unit rate (minor units), rounded half-up. */
export function lineAmount(quantity: string, rateMinor: number): number {
  const qty = parseDecimal(quantity);
  return divideHalfUp(qty.value * BigInt(rateMinor), 10n ** BigInt(qty.scale));
}
