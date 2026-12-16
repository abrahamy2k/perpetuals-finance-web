import type { Decimal } from "../decimal";
import type { Direction } from "../types";
import type { GapOutcome } from "../staleGap";
import { liquidationDuringGap } from "../staleGap";
import type { RestoredGap } from "./marketData";
import type { CandleInterval, VenueCandle } from "./venue";
import { candleSnapshotRequest } from "./venue";

/**
 * Candles (live-data.md §2 and §7): one request when market detail opens, for the chart and the
 * 24h high; one request on Restored, for the liquidation check across the gap.
 */

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
/** The venue keeps only the most recent 5,000 candles of an interval. */
const VENUE_CANDLE_LIMIT = 5_000;

/** Market detail: the last 24 hours in 15 minute candles. */
export function dayCandleRequest(coin: string, now: number) {
  return candleSnapshotRequest(coin, "15m", now - DAY_MS, now);
}

/** The 24h high: the largest high among the candles of the last 24 hours, if any. */
export function high24h(candles: readonly VenueCandle[], now: number): Decimal | undefined {
  let high: Decimal | undefined;
  for (const candle of candles) {
    if (candle.closeTime < now - DAY_MS || candle.openTime > now) continue;
    if (high === undefined || candle.high.greaterThan(high)) high = candle.high;
  }
  return high;
}

/** Gap check: 1 minute candles, or 15 minute ones past 5,000 minutes. */
export function gapCandleRequest(coin: string, gap: RestoredGap) {
  const interval: CandleInterval = gap.restoredAt - gap.staleSince > VENUE_CANDLE_LIMIT * MINUTE_MS ? "15m" : "1m";
  return candleSnapshotRequest(coin, interval, gap.staleSince, gap.restoredAt);
}

/** The liquidation check for one position across a gap, from the gap's candles (empty if the request failed). */
export function checkGap(
  direction: Direction,
  liquidationPrice: Decimal,
  gap: RestoredGap,
  candles: readonly VenueCandle[],
): GapOutcome {
  return liquidationDuringGap(direction, liquidationPrice, {
    ...gap,
    candles: candles.map(({ openTime, closeTime, high, low }) => ({ openTime, closeTime, high, low })),
  });
}
