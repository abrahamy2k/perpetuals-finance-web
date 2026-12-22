import type { CoinMark, CoinTicker } from "../coinIcons";
import { COIN_TICKERS, coinMark } from "../coinIcons";
import type { Decimal } from "../decimal";
import { ONE, exact } from "../decimal";
import { rememberedLeverage } from "../ticket";
import type { MarginTier, TradingRules } from "../types";
import { maintenanceRate } from "../venueMargin";
import type { VenueAssetContext, VenueSnapshot } from "./venue";

/**
 * Markets in live mode (live-data.md §5, flows.md §7 Live mode): the spec's markets that the
 * venue lists under the same name and has not delisted, in the spec's order. A market the venue
 * does not list is hidden, never shown with a demo price. `k`-prefixed names (priced per 1,000
 * units) and other dexes' names are not matched.
 */

/** Live fee at each fill: the venue's base taker rate (PM ruling, 16 Dec 2026). */
export const LIVE_FEE_RATE = exact("0.00045");
export const LIVE_MINIMUM_MARGIN = exact("10");

const NAMES: Readonly<Record<CoinTicker, string>> = {
  BTC: "Bitcoin", ETH: "Ethereum", XRP: "XRP", SOL: "Solana", LTC: "Litecoin", UNI: "Uniswap",
  ADA: "Cardano", TRX: "Tron", DOGE: "Dogecoin", PENGU: "Pudgy Penguins", JUP: "Jupiter",
  DOT: "Polkadot", BNB: "BNB", LINK: "Chainlink", ARB: "Arbitrum", SUSHI: "Sushi",
  SUI: "Sui", AVAX: "Avalanche", NEAR: "NEAR Protocol", RENDER: "Render", LDO: "Lido DAO", TIA: "Celestia",
};

export interface LiveMarketStats {
  /** Funding per hour as a fraction (the venue's `funding`; unit to confirm with the probe). */
  readonly fundingRatePerHour: Decimal | undefined;
  /** Open interest in dollars: the venue's figure, read as base units, times the mark. */
  readonly openInterest: Decimal | undefined;
  readonly volume24h: Decimal | undefined;
}

export interface LiveMarket {
  readonly symbol: string;
  readonly baseAsset: CoinTicker;
  readonly name: string;
  readonly price: Decimal;
  /** `mark ÷ previous day price − 1`; undefined when the previous price is missing or zero. */
  readonly change24h: Decimal | undefined;
  readonly maxLeverage: number;
  readonly tiers: readonly MarginTier[];
  readonly rules: TradingRules;
  readonly mark: CoinMark;
  readonly stats: LiveMarketStats;
  /** Position in the spec's list, for a stable order. */
  readonly order: number;
}

export function liveRules(tiers: readonly MarginTier[]): TradingRules {
  const first = tiers.toSorted((a, b) => a.lowerBound.comparedTo(b.lowerBound))[0];
  if (first === undefined) throw new Error("A market needs at least one margin tier");
  return {
    maintenanceMarginRate: maintenanceRate(first.maxLeverage),
    feeRate: LIVE_FEE_RATE,
    minimumMargin: LIVE_MINIMUM_MARGIN,
    liquidation: { kind: "venueIsolated", tiers },
  };
}

export function change24h(context: VenueAssetContext): Decimal | undefined {
  const previous = context.prevDayPx;
  if (previous === undefined || previous.lessThanOrEqualTo(0)) return undefined;
  return context.markPx.dividedBy(previous).minus(ONE);
}

function stats(context: VenueAssetContext): LiveMarketStats {
  return {
    fundingRatePerHour: context.funding,
    openInterest: context.openInterest?.times(context.markPx),
    volume24h: context.dayNtlVlm,
  };
}

/** The market with a fresh asset context applied. */
export function withContext(market: LiveMarket, context: VenueAssetContext): LiveMarket {
  return { ...market, price: context.markPx, change24h: change24h(context), stats: stats(context) };
}

/** The spec's markets the venue lists, in the spec's order. A listed market with no valid mark waits. */
export function listedMarkets(snapshot: VenueSnapshot): LiveMarket[] {
  const byName = new Map(snapshot.assets.map((entry) => [entry.asset.name, entry]));
  const markets: LiveMarket[] = [];
  COIN_TICKERS.forEach((ticker, order) => {
    const entry = byName.get(ticker);
    if (entry === undefined || entry.asset.isDelisted || entry.context === undefined) return;
    const { asset, context } = entry;
    const table = asset.marginTableId === undefined ? undefined : snapshot.marginTables.get(asset.marginTableId);
    const tiers = table ?? [{ lowerBound: exact("0"), maxLeverage: asset.maxLeverage }];
    markets.push({
      symbol: `${ticker}-USD`,
      baseAsset: ticker,
      name: NAMES[ticker],
      price: context.markPx,
      change24h: change24h(context),
      maxLeverage: asset.maxLeverage,
      tiers,
      rules: liveRules(tiers),
      mark: coinMark(ticker),
      stats: stats(context),
      order,
    });
  });
  return markets;
}

/**
 * Home Top gainers and losers in live mode: the highest rises and the deepest falls over 24 hours
 * among the listed markets. Each is a spec market, so each row opens a true market detail.
 * Ties keep the spec's order.
 */
export function gainersAndLosers(
  markets: readonly LiveMarket[],
  count = 3,
): { gainers: LiveMarket[]; losers: LiveMarket[] } {
  const priced = markets.filter((m): m is LiveMarket & { change24h: Decimal } => m.change24h !== undefined);
  const byChange = (sign: 1 | -1) => (a: LiveMarket & { change24h: Decimal }, b: LiveMarket & { change24h: Decimal }) =>
    sign * b.change24h.comparedTo(a.change24h) || a.order - b.order;
  return {
    gainers: priced.filter((m) => m.change24h.greaterThan(0)).toSorted(byChange(1)).slice(0, count),
    losers: priced.filter((m) => m.change24h.lessThan(0)).toSorted(byChange(-1)).slice(0, count),
  };
}

/**
 * The remembered leverage in live mode: clamped to the venue's maximum, then kept only if it opens
 * Safe. The fallback is 3X, or the venue's maximum when that is lower, so it never exceeds the market.
 */
export function liveRememberedLeverage(lastLeverage: number | undefined, market: LiveMarket): number {
  return rememberedLeverageUnder(lastLeverage, market.maxLeverage, market.rules);
}

/** The same rule for any maximum and rules: clamp, keep if Safe, else min(3X, maximum). */
export function rememberedLeverageUnder(lastLeverage: number | undefined, maxLeverage: number, rules: TradingRules): number {
  const maximum = Math.max(maxLeverage, 1);
  const clamped = lastLeverage === undefined ? undefined : Math.min(lastLeverage, maximum);
  return Math.min(rememberedLeverage(clamped, rules), maximum);
}
