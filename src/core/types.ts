import type { Decimal } from "./decimal";

export type Direction = "long" | "short";

export type OrderKind = { readonly type: "market" } | { readonly type: "limit"; readonly price: Decimal };

/** A perpetual market, quoted in dollars. */
export interface Market {
  /** Market name as shown to the user, for example `SOL-USD`. */
  readonly symbol: string;
  /** Ticker of the underlying asset, for example `SOL`. */
  readonly baseAsset: string;
  readonly name: string;
  readonly price: Decimal;
  /** Change over 24 hours as a fraction: -0.0075 is minus 0.75 percent. */
  readonly change24h: Decimal;
  readonly maxLeverage: number;
}

export interface MarketStats {
  readonly volume24h: Decimal;
  readonly high24h: Decimal;
  readonly openInterest: Decimal;
  /** Funding rate per hour as a fraction. Longs pay shorts when it is positive. */
  readonly fundingRatePerHour: Decimal;
}

/** Take profit and stop loss prices. The product calls the pair "Auto close". */
export interface AutoClose {
  readonly takeProfit?: Decimal | undefined;
  readonly stopLoss?: Decimal | undefined;
}

/** One margin tier of a venue market: from this notional (dollars), at most this leverage. */
export interface MarginTier {
  readonly lowerBound: Decimal;
  readonly maxLeverage: number;
}

/**
 * How the liquidation price is found.
 * - `entryNotional` (demo, flows.md §7): maintenance is `maintenanceMarginRate` of the entry notional.
 * - `venueIsolated` (live mode, flows.md §7 Live mode): the venue's isolated rule, maintenance on the
 *   notional at the liquidation price, rate `1 ÷ (2 × maxLeverage)` of the matching tier, with the
 *   tier's deduction so the maintenance margin is continuous in the position value.
 */
export type LiquidationModel =
  | { readonly kind: "entryNotional" }
  | { readonly kind: "venueIsolated"; readonly tiers: readonly MarginTier[] };

/** The venue rules every calculation depends on. Demo assumptions until a real venue replaces them. */
export interface TradingRules {
  /** Maintenance margin as a share of the entry notional (the size). Used by the `entryNotional` model. */
  readonly maintenanceMarginRate: Decimal;
  /** Fee on the notional at each fill: the size on open, quantity times exit price on close. */
  readonly feeRate: Decimal;
  /** Smallest margin, in dollars. Applies in size mode and to what remains after a partial close. */
  readonly minimumMargin: Decimal;
  /** Liquidation model. Absent means `entryNotional`, the demo rule. */
  readonly liquidation?: LiquidationModel | undefined;
}

/** An open position with isolated margin. */
export interface Position {
  readonly id: string;
  readonly marketSymbol: string;
  readonly direction: Direction;
  /** Leverage chosen at open. After margin is added the effective leverage is `size ÷ margin`. */
  readonly leverage: number;
  readonly margin: Decimal;
  /** Entry notional in dollars. Fixed for the life of the position; a partial close scales it. */
  readonly size: Decimal;
  readonly entryPrice: Decimal;
  readonly autoClose: AutoClose;
}
