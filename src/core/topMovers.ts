import type { Decimal } from "./decimal";

/** The most markets Top movers shows. */
export const TOP_MOVERS = 4;

/**
 * Top movers (shared rule): largest absolute 24 hour change first, ties in listing order, recent markets and
 * markets without a change left out, four at most.
 */
export function topMovers<T>(
  markets: readonly T[],
  recent: readonly string[],
  key: (market: T) => string,
  change: (market: T) => Decimal | undefined,
  count = TOP_MOVERS,
): T[] {
  return markets
    .map((market, index) => ({ market, index, change: change(market) }))
    .filter((m): m is { market: T; index: number; change: Decimal } => m.change !== undefined && !recent.includes(key(m.market)))
    .toSorted((a, b) => b.change.abs().comparedTo(a.change.abs()) || a.index - b.index)
    .slice(0, count)
    .map((m) => m.market);
}
