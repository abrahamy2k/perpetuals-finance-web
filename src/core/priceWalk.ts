import { Decimal, ONE, max, rounded, whole } from "./decimal";
import { priceScale } from "./format";
import { SeededGenerator } from "./seededGenerator";
import type { Market } from "./types";

export interface PriceTick {
  readonly symbol: string;
  readonly price: Decimal;
  /** Position of this tick in the feed, starting at 1. */
  readonly sequence: number;
}

const BASIS_POINTS = new Decimal(10_000);

/**
 * A repeatable random walk over a set of markets. Demo data, not real prices.
 * Each step moves every price by a whole number of basis points drawn from the seed,
 * so a seed replays the same session in tests, the lab and recordings.
 * Mirrors `DemoPriceWalk` in the Swift core.
 */
export class DemoPriceWalk {
  private readonly prices: { symbol: string; price: Decimal }[];
  private readonly generator: SeededGenerator;
  private sequence = 0;

  constructor(
    markets: readonly Pick<Market, "symbol" | "price">[],
    seed: bigint,
    readonly maxStepBasisPoints = 15,
  ) {
    if (maxStepBasisPoints <= 0) throw new Error("The step must be at least one basis point");
    this.prices = markets.map((market) => ({ symbol: market.symbol, price: market.price }));
    this.generator = new SeededGenerator(seed);
  }

  /** Advances every market by one step and returns the new prices. */
  next(): PriceTick[] {
    this.sequence += 1;
    const span = BigInt(2 * this.maxStepBasisPoints + 1);
    return this.prices.map((entry) => {
      const basisPoints = Number(this.generator.next() % span) - this.maxStepBasisPoints;
      const scale = priceScale(entry.price);
      const smallestPrice = new Decimal(1).dividedBy(new Decimal(10).pow(scale));
      const moved = rounded(entry.price.times(ONE.plus(whole(basisPoints).dividedBy(BASIS_POINTS))), scale);
      entry.price = max(moved, smallestPrice);
      return { symbol: entry.symbol, price: entry.price, sequence: this.sequence };
    });
  }
}
