/**
 * Money handling — mirrors api/app/services/money.py.
 *
 * Amounts are integers in minor units. Percentages and quantities arrive as
 * decimal strings and are evaluated with BigInt, not floats: `0.1 + 0.2` style
 * drift on a customer's invoice total is the one bug this product cannot ship.
 */

const EXPONENTS: Record<string, number> = {
  JPY: 0, KRW: 0, VND: 0, CLP: 0, ISK: 0, PYG: 0,
  UGX: 0, RWF: 0, XAF: 0, XOF: 0, XPF: 0, KMF: 0, DJF: 0,
  BHD: 3, IQD: 3, JOD: 3, KWD: 3, LYD: 3, OMR: 3, TND: 3,
};

export function exponent(currency: string): number {
  return EXPONENTS[currency.toUpperCase()] ?? 2;
}

type Decimal = { value: bigint; scale: number };

const ZERO: Decimal = { value: 0n, scale: 0 };

/** Parse a user-typed decimal string. Anything unparseable reads as zero. */
export function parseDecimal(input: string): Decimal {
  const text = (input ?? "").trim().replace(/,/g, "");
  if (!text || !/^-?\d*(\.\d*)?$/.test(text)) return ZERO;

  const negative = text.startsWith("-");
  const [whole = "", fraction = ""] = text.replace(/^-/, "").split(".");
  const digits = `${whole || "0"}${fraction}`;
  if (!/^\d+$/.test(digits)) return ZERO;

  const value = BigInt(digits) * (negative ? -1n : 1n);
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
