import type { Decimal } from "./decimal";
import * as TradingMath from "./math";
import type { AutoClose, Direction, Market, OrderKind, TradingRules } from "./types";

/** The order being built on the trade screen, before it is valid or confirmed. */
export interface OrderTicket {
  readonly market: Market;
  readonly direction: Direction;
  readonly kind: OrderKind;
  /** What the user puts in. `undefined` while nothing is typed. */
  readonly margin?: Decimal | undefined;
  readonly leverage: number;
  readonly autoClose: AutoClose;
}

/** Price the position would open at: the market price, or the limit price. */
export function entryPrice(ticket: OrderTicket): Decimal {
  return ticket.kind.type === "limit" ? ticket.kind.price : ticket.market.price;
}

/** Every figure the ticket and the review sheet show for an order. Values are exact. */
export interface OrderPreview {
  readonly marketSymbol: string;
  readonly direction: Direction;
  readonly kind: OrderKind;
  readonly margin: Decimal;
  readonly leverage: number;
  readonly size: Decimal;
  readonly quantity: Decimal;
  readonly entryPrice: Decimal;
  readonly liquidationPrice: Decimal;
  /** Gap between the entry price and the liquidation price, as a fraction of the entry price. */
  readonly distanceToLiquidation: Decimal;
  readonly fee: Decimal;
  readonly autoClose: AutoClose;
  /** Dollar result if the take profit is reached, before fees. */
  readonly takeProfitResult?: Decimal | undefined;
  /** Dollar result if the stop loss is reached, before fees. Negative. */
  readonly stopLossResult?: Decimal | undefined;
}

export function orderPreview(ticket: OrderTicket, margin: Decimal, rules: TradingRules): OrderPreview {
  const entry = entryPrice(ticket);
  const size = TradingMath.size(margin, ticket.leverage);
  const quantity = TradingMath.quantity(size, entry);
  const liquidationPrice = TradingMath.liquidationPrice(
    ticket.direction,
    entry,
    ticket.leverage,
    rules.maintenanceMarginRate,
  );
  const resultAt = (price: Decimal | undefined): Decimal | undefined =>
    price === undefined ? undefined : TradingMath.unrealisedPnL(ticket.direction, quantity, entry, price);

  return {
    marketSymbol: ticket.market.symbol,
    direction: ticket.direction,
    kind: ticket.kind,
    margin,
    leverage: ticket.leverage,
    size,
    quantity,
    entryPrice: entry,
    liquidationPrice,
    distanceToLiquidation: TradingMath.distanceToLiquidation(entry, liquidationPrice),
    fee: TradingMath.fee(size, rules.takerFeeRate),
    autoClose: ticket.autoClose,
    takeProfitResult: resultAt(ticket.autoClose.takeProfit),
    stopLossResult: resultAt(ticket.autoClose.stopLoss),
  };
}

/** A reason the ticket cannot be reviewed yet. Each carries the figure its message needs. */
export type TicketIssue =
  | { readonly type: "aboveAvailable"; readonly available: Decimal }
  | { readonly type: "belowMinimum"; readonly minimumPositionSize: Decimal }
  | { readonly type: "leverageOutOfRange"; readonly maximum: number }
  | { readonly type: "limitPriceMissing" }
  /** The take profit is not on the profitable side of the entry price. */
  | { readonly type: "takeProfitWrongSide"; readonly entryPrice: Decimal }
  /** The stop loss is not on the losing side of the entry price. */
  | { readonly type: "stopLossWrongSide"; readonly entryPrice: Decimal }
  /** The position would be liquidated before the stop loss is reached. */
  | { readonly type: "stopLossBeyondLiquidation"; readonly liquidationPrice: Decimal };

export type TicketState =
  /** Nothing typed yet. */
  | { readonly type: "empty" }
  | { readonly type: "valid"; readonly preview: OrderPreview }
  /** The preview is still provided when it can be computed, so the screen keeps showing figures. */
  | { readonly type: "invalid"; readonly preview?: OrderPreview | undefined; readonly issues: readonly TicketIssue[] };

export function evaluateTicket(ticket: OrderTicket, available: Decimal, rules: TradingRules): TicketState {
  const margin = ticket.margin;
  if (margin === undefined || margin.lessThanOrEqualTo(0)) return { type: "empty" };

  if (ticket.kind.type === "limit" && ticket.kind.price.lessThanOrEqualTo(0)) {
    return { type: "invalid", issues: [{ type: "limitPriceMissing" }] };
  }
  if (!Number.isInteger(ticket.leverage) || ticket.leverage < 1 || ticket.leverage > ticket.market.maxLeverage) {
    return { type: "invalid", issues: [{ type: "leverageOutOfRange", maximum: ticket.market.maxLeverage }] };
  }

  const preview = orderPreview(ticket, margin, rules);
  const issues: TicketIssue[] = [];
  if (margin.greaterThan(available)) {
    issues.push({ type: "aboveAvailable", available });
  }
  if (preview.size.lessThan(rules.minimumPositionSize)) {
    issues.push({ type: "belowMinimum", minimumPositionSize: rules.minimumPositionSize });
  }
  issues.push(...autoCloseIssues(preview));

  return issues.length === 0 ? { type: "valid", preview } : { type: "invalid", preview, issues };
}

/**
 * Checks take profit and stop loss against the entry and liquidation prices.
 * A stop loss is valid only between the entry price and the liquidation price.
 */
export function autoCloseIssues(preview: OrderPreview): TicketIssue[] {
  const issues: TicketIssue[] = [];
  const entry = preview.entryPrice;
  const liquidation = preview.liquidationPrice;
  const isLong = preview.direction === "long";
  const { takeProfit, stopLoss } = preview.autoClose;

  if (takeProfit !== undefined) {
    const isProfitable = isLong ? takeProfit.greaterThan(entry) : takeProfit.lessThan(entry);
    if (!isProfitable) issues.push({ type: "takeProfitWrongSide", entryPrice: entry });
  }
  if (stopLoss !== undefined) {
    const isLosingSide = isLong ? stopLoss.lessThan(entry) : stopLoss.greaterThan(entry);
    const isBeforeLiquidation = isLong ? stopLoss.greaterThan(liquidation) : stopLoss.lessThan(liquidation);
    if (!isLosingSide) {
      issues.push({ type: "stopLossWrongSide", entryPrice: entry });
    } else if (!isBeforeLiquidation) {
      issues.push({ type: "stopLossBeyondLiquidation", liquidationPrice: liquidation });
    }
  }
  return issues;
}
