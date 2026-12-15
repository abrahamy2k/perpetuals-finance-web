import { Decimal, exact, rounded } from "./decimal";

/**
 * One place that turns numbers into the text the interface shows.
 * A period as the decimal mark, a comma between thousands, the sign before the
 * currency symbol, a true minus sign and no sign on zero. Output never depends
 * on the device locale. Mirrors `NumberFormat` in the Swift core.
 */

export const MINUS_SIGN = "−";

const ONE_TENTH = exact("0.1");
const COMPACT_UNITS: ReadonlyArray<readonly [Decimal, string]> = [
  [new Decimal("1e9"), "B"],
  [new Decimal("1e6"), "M"],
  [new Decimal("1e3"), "K"],
];

/** A dollar amount with two decimals: `$1,950.14`, `−$107.69`. */
export function dollars(amount: Decimal): string {
  const value = rounded(amount, 2);
  return (value.isNegative() && !value.isZero() ? MINUS_SIGN : "") + "$" + fixed(value, 2);
}

/** A gain or loss with its sign: `+$8.85`, `−$107.69`, `$0.00`. */
export function signedDollars(amount: Decimal): string {
  const value = rounded(amount, 2);
  return sign(value) + "$" + fixed(value, 2);
}

/** Decimals for a market price: 1 and above, two; 0.1 to under 1, four; under 0.1, six. */
export function priceScale(price: Decimal): number {
  const magnitude = price.abs();
  if (magnitude.greaterThanOrEqualTo(1)) return 2;
  if (magnitude.greaterThanOrEqualTo(ONE_TENTH)) return 4;
  return 6;
}

/** A market price, with decimals that follow its magnitude: `$187.01`, `$0.036704`. */
export function price(value: Decimal): string {
  return "$" + fixed(value, priceScale(value));
}

/** A market statistic shortened with K, M or B: `$5.93B`. Balances and results are never shortened. */
export function compactDollars(amount: Decimal): string {
  const magnitude = amount.abs();
  for (const [threshold, suffix] of COMPACT_UNITS) {
    if (magnitude.greaterThanOrEqualTo(threshold)) {
      return "$" + fixed(magnitude.dividedBy(threshold), 2, false) + suffix;
    }
  }
  return dollars(amount);
}

/** A change or a return, signed, two decimals: `+12.64%`, `−0.75%`, `0.00%`. */
export function signedPercent(fraction: Decimal): string {
  const value = rounded(fraction.times(100), 2);
  return sign(value) + fixed(value, 2) + "%";
}

/** A distance or a buffer, unsigned, one decimal: `19.5%`. */
export function distancePercent(fraction: Decimal): string {
  return fixed(rounded(fraction.times(100), 1), 1) + "%";
}

/** A funding rate, four decimals: `0.0041%`, `−0.0041%`. */
export function fundingPercent(fraction: Decimal): string {
  const value = rounded(fraction.times(100), 4);
  return (value.isNegative() && !value.isZero() ? MINUS_SIGN : "") + fixed(value, 4) + "%";
}

/** Leverage as a whole number and a capital X: `5X`. */
export function leverage(value: number): string {
  return `${value}X`;
}

/** A quantity of the asset with up to four decimals and its ticker: `1.8716 SOL`. */
export function quantity(value: Decimal, asset: string): string {
  let text = fixed(value, 4);
  if (text.includes(".")) {
    text = text.replace(/0+$/, "").replace(/\.$/, "");
  }
  return `${text} ${asset}`;
}

/** Digits of the absolute value at a fixed number of decimals, with optional thousands separators. */
export function fixed(value: Decimal, scale: number, grouping = true): string {
  const text = rounded(value.abs(), scale).toFixed(scale);
  const [whole = "0", fraction] = text.split(".");
  const integerPart = grouping ? grouped(whole) : whole;
  return fraction === undefined ? integerPart : `${integerPart}.${fraction}`;
}

/** Inserts a comma every three digits from the right: `1950` becomes `1,950`. */
export function grouped(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function sign(value: Decimal): string {
  if (value.isZero()) return "";
  return value.isPositive() ? "+" : MINUS_SIGN;
}
