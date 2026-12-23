import type { DemoAccount } from "./account";
import type { Decimal } from "./decimal";
import { ONE, exact, rounded, whole } from "./decimal";
import { DEMO_AVAILABLE } from "./demoData";
import { priceScale } from "./format";
import type { LiveMarket } from "./live/markets";
import { maintenanceRate } from "./venueMargin";
import type { Position } from "./types";

/**
 * The three example positions, placed once around the price of the moment the visit starts. SOL and ETH
 * open with a gain; DOGE is solved backwards from its liquidation price, so its state is chosen.
 * Only margins, leverages and these ratios are chosen; every other figure comes from the core.
 */

/** SOL long and ETH short: the entry, as a share of the first mark. */
const SOL_ENTRY = exact("0.9753");
const ETH_ENTRY = exact("1.0138");
/** SOL's take profit and stop loss, as a share of its entry. */
const TAKE_PROFIT = exact("1.10");
const STOP_LOSS = exact("0.95");
/**
 * DOGE opens this far from liquidation. Not 0.043: rounding the entry could then show 4.2%. It holds up to a
 * mark of about $0.99: from there the entry reaches a dollar and is rounded to two decimals, not four.
 */
export const DOGE_OPENING_DISTANCE = exact("0.0435");

/**
 * How the DOGE long opens. `calm` is a visit: far from liquidation and at a small loss, so nothing is at risk
 * and Home starts with no warning. `caution` is there to show the warning.
 */
export type DogeStart = "calm" | "caution";
const DOGE_STARTS = {
  calm: { leverage: 5, distance: exact("0.14") },
  caution: { leverage: 10, distance: DOGE_OPENING_DISTANCE },
} as const;

/** The markets the example positions are in. Without them a visit cannot start. */
export const SEEDED_MARKETS = ["SOL-USD", "ETH-USD", "DOGE-USD"] as const;

/** An entry reads and counts the same: it is rounded to the decimals its price is shown with. */
function asShown(price: Decimal): Decimal {
  return rounded(price, priceScale(price));
}

/** The entry of a long at `leverage` whose liquidation price is `distance` below the mark, under the venue's rule. */
export function entryForDistance(mark: Decimal, distance: Decimal, leverage: number, maxLeverage: number): Decimal {
  const liquidation = mark.times(ONE.minus(distance));
  return liquidation.times(ONE.minus(maintenanceRate(maxLeverage))).dividedBy(ONE.minus(ONE.dividedBy(whole(leverage))));
}

/** The example positions on these markets, or nothing when one of the three is missing or no longer allows its leverage. */
export function seededPositions(market: (symbol: string) => LiveMarket | undefined, dogeStart: DogeStart = "caution"): readonly Position[] | undefined {
  const [sol, eth, doge] = SEEDED_MARKETS.map(market);
  if (!sol || !eth || !doge || sol.maxLeverage < 5 || eth.maxLeverage < 10 || doge.maxLeverage < 10) return undefined;
  const start = DOGE_STARTS[dogeStart];
  const solEntry = asShown(sol.price.times(SOL_ENTRY));
  return [
    {
      id: "demo-sol-long",
      marketSymbol: sol.symbol,
      direction: "long",
      leverage: 5,
      margin: whole(70),
      size: whole(350),
      entryPrice: solEntry,
      autoClose: { takeProfit: asShown(solEntry.times(TAKE_PROFIT)), stopLoss: asShown(solEntry.times(STOP_LOSS)) },
    },
    {
      id: "demo-eth-short",
      marketSymbol: eth.symbol,
      direction: "short",
      leverage: 10,
      margin: whole(150),
      size: whole(1500),
      entryPrice: asShown(eth.price.times(ETH_ENTRY)),
      autoClose: {},
    },
    {
      id: "demo-doge-long",
      marketSymbol: doge.symbol,
      direction: "long",
      leverage: start.leverage,
      margin: whole(200),
      size: whole(200 * start.leverage),
      entryPrice: asShown(entryForDistance(doge.price, start.distance, start.leverage, doge.maxLeverage)),
      autoClose: {},
    },
  ];
}

/** The account a visit starts with on these markets. */
export function seededAccount(market: (symbol: string) => LiveMarket | undefined, dogeStart: DogeStart = "caution"): DemoAccount | undefined {
  const positions = seededPositions(market, dogeStart);
  return positions && { available: DEMO_AVAILABLE, positions, orders: [] };
}
