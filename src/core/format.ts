import type { Decimal as DecimalValue } from "./decimal";
import { Decimal, exact, rounded, settled } from "./decimal";
import type { Direction } from "./types";

/**
 * One place that turns numbers into the text the interface shows.
 *
 * Money and prices round half up. Two figures round toward danger instead: the
 * liquidation price rounds toward the mark, and distance and buffer round down,
 * so a rounded figure never reads safer than the exact one.
 *
 * The sign comes before the currency symbol, the minus is a true minus sign and
 * zero has no sign. Separators follow the region passed in (US by default); the
 * currency is always dollars with the $ symbol. Mirrors `NumberFormat` in the Swift core.
 */

export const MINUS_SIGN = "−";

/** The decimal mark and the thousands separator of a region. */
export interface Separators {
  readonly decimal: string;
  readonly grouping: string;
}

export const US_SEPARATORS: Separators = { decimal: ".", grouping: "," };

const ONE_TENTH = exact("0.1");
const HUNDRED = new Decimal(100);
const THOUSAND = new Decimal(1000);
/** Smallest unit first; T is the largest. */
const COMPACT_UNITS: ReadonlyArray<readonly [DecimalValue, string]> = [
  [new Decimal("1e3"), "K"],
  [new Decimal("1e6"), "M"],
  [new Decimal("1e9"), "B"],
  [new Decimal("1e12"), "T"],
];

/**
 * A share that is closed, in whole percent. A part is never called the whole, and something is never called nothing:
 * just under all of it reads 99%, and the smallest part 1%.
 */
export function shareText(share: DecimalValue): string {
  if (share.greaterThanOrEqualTo(1)) return "100%";
  return `${Math.min(99, Math.max(1, rounded(share.times(100), 0).toNumber()))}%`;
}

type Rounding = typeof Decimal.ROUND_HALF_UP | typeof Decimal.ROUND_CEIL | typeof Decimal.ROUND_FLOOR;

/** A dollar amount with two decimals: `$1,950.14`, `−$107.69`. */
export function dollars(amount: DecimalValue, separators: Separators = US_SEPARATORS): string {
  const value = rounded(amount, 2);
  return localise(minus(value) + "$" + fixed(value, 2), separators);
}

/** A gain or loss with its sign: `+$8.85`, `−$107.69`, `$0.00`. */
export function signedDollars(amount: DecimalValue, separators: Separators = US_SEPARATORS): string {
  const value = rounded(amount, 2);
  return localise(sign(value) + "$" + fixed(value, 2), separators);
}

/**
 * Decimals for a market price: 1 and above, two; 0.1 to under 1, four; under 0.1, six.
 * The band is chosen after the rounding used to display the price: a price whose rounded
 * value reaches the band above takes that band's decimals, so 0.99999 reads `$1.00`, never
 * `$1.0000`, and a long liquidation price of 0.99994 rounded up reads `$1.00`.
 */
export function priceScale(price: DecimalValue, rounding: Rounding = Decimal.ROUND_HALF_UP): number {
  const magnitude = price.abs();
  let scale = magnitude.greaterThanOrEqualTo(1) ? 2 : magnitude.greaterThanOrEqualTo(ONE_TENTH) ? 4 : 6;
  if (scale === 6 && price.toDecimalPlaces(6, rounding).abs().greaterThanOrEqualTo(ONE_TENTH)) scale = 4;
  if (scale === 4 && price.toDecimalPlaces(4, rounding).abs().greaterThanOrEqualTo(1)) scale = 2;
  return scale;
}

/** A market price, with decimals that follow its magnitude: `$187.01`, `$0.036704`. */
export function price(value: DecimalValue, separators: Separators = US_SEPARATORS): string {
  return localise(priceText(value, Decimal.ROUND_HALF_UP), separators);
}

/**
 * A liquidation price, rounded toward the mark at display precision: up for a long,
 * down for a short. `146.832` reads `$146.84` on a long; `4,207.5375` reads `$4,207.53` on a short.
 */
export function liquidationPrice(
  value: DecimalValue,
  direction: Direction,
  separators: Separators = US_SEPARATORS,
): string {
  return localise(priceText(value, direction === "long" ? Decimal.ROUND_CEIL : Decimal.ROUND_FLOOR), separators);
}

/**
 * A market statistic shortened with K, M, B or T: `$5.93B`. Balances and results are never shortened.
 * The unit is chosen after rounding: 999.995 rounds to $1,000.00, so it reads `$1.00K`; 999,999
 * rounds to 1000.00K, so it reads `$1.00M`. A negative amount keeps its sign: `−$42.50M`.
 */
export function compactDollars(amount: DecimalValue, separators: Separators = US_SEPARATORS): string {
  const magnitude = amount.abs();
  let index = COMPACT_UNITS.findLastIndex(([threshold]) => magnitude.greaterThanOrEqualTo(threshold));
  if (index < 0 && rounded(magnitude, 2).greaterThanOrEqualTo(unitAt(0)[0])) index = 0;
  if (index < 0) return dollars(amount, separators);
  let scaled = rounded(magnitude.dividedBy(unitAt(index)[0]), 2);
  if (scaled.greaterThanOrEqualTo(THOUSAND) && index + 1 < COMPACT_UNITS.length) {
    index += 1;
    scaled = rounded(magnitude.dividedBy(unitAt(index)[0]), 2);
  }
  return localise(minus(amount) + "$" + fixed(scaled, 2, false) + unitAt(index)[1], separators);
}

function unitAt(index: number): readonly [DecimalValue, string] {
  const unit = COMPACT_UNITS[index];
  if (unit === undefined) throw new Error(`No compact unit at ${index}`);
  return unit;
}

/** A change or a return, signed, two decimals: `+12.64%`, `−0.75%`, `0.00%`. */
export function signedPercent(fraction: DecimalValue, separators: Separators = US_SEPARATORS): string {
  const value = rounded(fraction.times(HUNDRED), 2);
  return localise(sign(value) + fixed(value, 2, false) + "%", separators);
}

/** An unsigned percentage with two decimals, as in a price move: `0.18%`. */
export function percent(fraction: DecimalValue, separators: Separators = US_SEPARATORS): string {
  return localise(fixed(rounded(fraction.times(HUNDRED), 2), 2, false) + "%", separators);
}

/**
 * Distance to liquidation or buffer, rounded down: one decimal from 1%, two under 1%.
 * `0.21482` reads `21.4%`; at 80X `0.0075` reads `0.75%`, never `0.8%`.
 */
export function riskPercent(fraction: DecimalValue, separators: Separators = US_SEPARATORS): string {
  const value = settled(fraction).times(HUNDRED);
  const scale = value.greaterThanOrEqualTo(1) ? 1 : 2;
  return localise(value.toDecimalPlaces(scale, Decimal.ROUND_FLOOR).toFixed(scale) + "%", separators);
}

/** Buffer left: a full buffer reads `100%`, anything else follows `riskPercent`. */
export function bufferPercent(fraction: DecimalValue, separators: Separators = US_SEPARATORS): string {
  return fraction.equals(1) ? "100%" : riskPercent(fraction, separators);
}

/** A funding rate, four decimals: `0.0041%`, `−0.0041%`. */
export function fundingPercent(fraction: DecimalValue, separators: Separators = US_SEPARATORS): string {
  const value = rounded(fraction.times(HUNDRED), 4);
  return localise(minus(value) + fixed(value, 4, false) + "%", separators);
}

/** Leverage chosen at open, a whole number and a capital X: `5X`. */
export function leverage(value: number): string {
  return `${value}X`;
}

/** Effective leverage after margin is added, up to one decimal: `8X`, `7.5X`. */
export function effectiveLeverage(value: DecimalValue, separators: Separators = US_SEPARATORS): string {
  const text = rounded(value, 1).toFixed(1);
  return localise((text.endsWith(".0") ? text.slice(0, -2) : text) + "X", separators);
}

/** A quantity of the asset with up to four decimals and its ticker: `1.8716 SOL`. */
export function quantity(value: DecimalValue, asset: string, separators: Separators = US_SEPARATORS): string {
  let text = fixed(value, 4);
  if (text.includes(".")) {
    text = text.replace(/0+$/, "").replace(/\.$/, "");
  }
  return `${localise(text, separators)} ${asset}`;
}

/** Position of the meter marker as a percentage of the track, one decimal: `97.5%`. */
export function meterMarker(fraction: DecimalValue, separators: Separators = US_SEPARATORS): string {
  return localise(fixed(rounded(fraction.times(HUNDRED), 1), 1, false) + "%", separators);
}

/** Digits of the absolute value at a fixed number of decimals, with optional thousands separators. */
export function fixed(value: DecimalValue, scale: number, grouping = true): string {
  return fixedRounded(rounded(value.abs(), scale), scale, grouping);
}

/** Inserts a comma every three digits from the right: `1950` becomes `1,950`. */
export function grouped(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** Replaces the US marks in formatted text with the region's: `$1,950.14` becomes `$1.950,14`. */
export function localise(text: string, separators: Separators = US_SEPARATORS): string {
  if (separators.decimal === "." && separators.grouping === ",") return text;
  return text.replace(/[.,]/g, (mark) => (mark === "," ? separators.grouping : separators.decimal));
}

function priceText(value: DecimalValue, rounding: Rounding): string {
  // Rounded up or down, a price a hair off a step would read one step away.
  const kept = settled(value);
  const scale = priceScale(kept, rounding);
  const result = kept.toDecimalPlaces(scale, rounding);
  return minus(result) + "$" + fixedRounded(result.abs(), scale, true);
}

function fixedRounded(value: DecimalValue, scale: number, grouping: boolean): string {
  const [whole = "0", fraction] = value.toFixed(scale).split(".");
  const integerPart = grouping ? grouped(whole) : whole;
  return fraction === undefined ? integerPart : `${integerPart}.${fraction}`;
}

function minus(value: DecimalValue): string {
  return value.isNegative() && !value.isZero() ? MINUS_SIGN : "";
}

function sign(value: DecimalValue): string {
  if (value.isZero()) return "";
  return value.isPositive() ? "+" : MINUS_SIGN;
}
