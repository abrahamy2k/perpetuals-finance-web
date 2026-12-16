import type { Decimal } from "./decimal";
import type { Direction } from "./types";

/**
 * Live mode: did a simulated position reach its liquidation price while prices were Stale?
 * (live-data.md §7, flows.md §7 Live mode.)
 *
 * On Restored the core reads the venue's candles that cover the gap. The first candle whose
 * low (long) or high (short) reaches the liquidation price liquidates the position at that
 * price, timed at the start of that candle, clamped to the start of the gap. With no candles,
 * or none that cross, the first restored mark decides. Reaching the line counts, as everywhere
 * else in the core.
 */

/** One venue candle: open and close times in epoch milliseconds, high and low as decimals. */
export interface GapCandle {
  readonly openTime: number;
  readonly closeTime: number;
  readonly high: Decimal;
  readonly low: Decimal;
}

export interface StaleGap {
  /** Time of the last valid mark before Stale, in epoch milliseconds. */
  readonly staleSince: number;
  /** Time of the first fresh mark, in epoch milliseconds. */
  readonly restoredAt: number;
  readonly firstRestoredMark: Decimal;
  /** Candles returned for the gap, in any order. Empty when the request failed. */
  readonly candles: readonly GapCandle[];
}

export type GapOutcome =
  | { readonly liquidated: false }
  | {
      readonly liquidated: true;
      /** Always the liquidation price: the line is the honest bound for a fill nobody saw. */
      readonly price: Decimal;
      /** When it happened, in epoch milliseconds, for "while prices were delayed, at {time}". */
      readonly at: number;
      /** What showed it: a candle inside the gap, or the first restored mark. */
      readonly basis: "candle" | "restoredMark";
    };

const NOT_LIQUIDATED: GapOutcome = { liquidated: false };

function reaches(direction: Direction, liquidationPrice: Decimal, low: Decimal, high: Decimal): boolean {
  return direction === "long"
    ? low.lessThanOrEqualTo(liquidationPrice)
    : high.greaterThanOrEqualTo(liquidationPrice);
}

export function liquidationDuringGap(direction: Direction, liquidationPrice: Decimal, gap: StaleGap): GapOutcome {
  if (gap.restoredAt < gap.staleSince) throw new Error("A gap must end after it starts");
  const covering = gap.candles
    .filter((candle) => candle.closeTime >= gap.staleSince && candle.openTime <= gap.restoredAt)
    .toSorted((a, b) => a.openTime - b.openTime);
  const crossing = covering.find((candle) => reaches(direction, liquidationPrice, candle.low, candle.high));
  if (crossing !== undefined) {
    return { liquidated: true, price: liquidationPrice, at: Math.max(crossing.openTime, gap.staleSince), basis: "candle" };
  }
  const mark = gap.firstRestoredMark;
  if (reaches(direction, liquidationPrice, mark, mark)) {
    return { liquidated: true, price: liquidationPrice, at: gap.restoredAt, basis: "restoredMark" };
  }
  return NOT_LIQUIDATED;
}
