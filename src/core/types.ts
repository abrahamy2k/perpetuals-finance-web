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

/** The venue rules every calculation depends on. */
export interface TradingRules {
  /** Share of the position size that must remain as margin before liquidation. */
  readonly maintenanceMarginRate: Decimal;
  /** Fee charged on the position size when opening and when closing. */
  readonly takerFeeRate: Decimal;
  /** Smallest position size that can be opened, in dollars. */
  readonly minimumPositionSize: Decimal;
}

/** An open position with isolated margin. */
export interface Position {
  readonly id: string;
  readonly marketSymbol: string;
  readonly direction: Direction;
  readonly leverage: number;
  readonly margin: Decimal;
  readonly entryPrice: Decimal;
  readonly autoClose: AutoClose;
}
