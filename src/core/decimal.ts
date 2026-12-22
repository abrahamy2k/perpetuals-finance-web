import DecimalBase from "decimal.js";

/**
 * Decimal arithmetic for money. Values never pass through a binary floating point
 * number: 0.175 as a double is 0.17499..., and the error would reach the screen.
 *
 * 38 significant digits and halves rounded away from zero, the same as
 * Foundation's `Decimal` with `.plain` rounding in the Swift core.
 */
export const Decimal = DecimalBase.clone({
  precision: 38,
  rounding: DecimalBase.ROUND_HALF_UP,
  toExpNeg: -40,
  toExpPos: 40,
});

export type Decimal = InstanceType<typeof Decimal>;

/** A decimal from its exact base ten text, for example `exact("187.01")`. */
export function exact(text: string): Decimal {
  if (!/^-?\d+(\.\d+)?$/.test(text)) {
    throw new Error(`Not a decimal number: ${text}`);
  }
  return new Decimal(text);
}

/** Decimal from a whole number. */
export function whole(value: number): Decimal {
  if (!Number.isInteger(value)) {
    throw new Error(`Not a whole number: ${value}`);
  }
  return new Decimal(value);
}

export const ZERO = new Decimal(0);
export const ONE = new Decimal(1);

/** Far past anything shown or compared, and well inside the digits that are kept. */
const SETTLED_PLACES = 20;

/**
 * A division that is exact on paper can be held a hair under it: a third is cut at its last digit, so 20% may be
 * stored as 19.999...%, and rounding that down would show 19.9%. Settling takes the cut away before a value is
 * rounded, compared with a threshold or drawn. Nothing that is truly under a step is lifted to it.
 */
export function settled(value: Decimal): Decimal {
  return value.toDecimalPlaces(SETTLED_PLACES, Decimal.ROUND_HALF_UP);
}

/** Rounds to a number of decimal places. Halves round away from zero. */
export function rounded(value: Decimal, scale: number): Decimal {
  return settled(value).toDecimalPlaces(scale, Decimal.ROUND_HALF_UP);
}

/** The value settled to cents, the unit every balance and result uses. */
export function cents(value: Decimal): Decimal {
  return rounded(value, 2);
}

export function max(a: Decimal, b: Decimal): Decimal {
  return a.greaterThanOrEqualTo(b) ? a : b;
}
