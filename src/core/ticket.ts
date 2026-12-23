import { liquidation, moveToLiquidation } from "./liquidationModel";
import { Decimal, ONE, cents, exact, rounded, settled } from "./decimal";
import { priceScale } from "./format";
import * as TradingMath from "./math";
import type { PositionSnapshot } from "./position";
import type { RiskAssessment } from "./risk";
import { assessRisk } from "./risk";
import type { AutoClose, Direction, Market, OrderKind, TradingRules } from "./types";

/** Leverage a ticket opens at when the remembered one would not open Safe. */
export const DEFAULT_LEVERAGE = 3;

/** Which field was typed last. It holds when leverage changes; the other is derived. */
export type AmountMode = "margin" | "size";

/** The order being built on the trade screen, before it is valid or confirmed. */
export interface OrderTicket {
  readonly market: Market;
  readonly direction: Direction;
  readonly kind: OrderKind;
  /** What the user typed, read as margin or size by `amountMode`. `undefined` while nothing is typed. */
  readonly amount?: Decimal | undefined;
  readonly amountMode: AmountMode;
  readonly leverage: number;
  readonly autoClose: AutoClose;
}

/**
 * Reference price of a ticket: the mark for a market order, the limit price for a limit order.
 * The position opens at it, and take profit and stop loss are validated against it.
 */
export function referencePrice(ticket: OrderTicket): Decimal {
  return ticket.kind.type === "limit" ? ticket.kind.price : ticket.market.price;
}

/** Margin and size for a typed amount: `S = M × L` in margin mode, `M = S ÷ L` in size mode. */
export function marginAndSize(amount: Decimal, mode: AmountMode, leverage: number): { margin: Decimal; size: Decimal } {
  return mode === "margin"
    ? { margin: amount, size: TradingMath.size(amount, leverage) }
    : { margin: TradingMath.marginForSize(amount, leverage), size: amount };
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
  /** Gap between the entry and the liquidation price, as a fraction of the entry: `1/L − mmr`. */
  readonly distanceToLiquidation: Decimal;
  /** A new position has a full buffer, so its state comes from the distance floor. */
  readonly assessment: RiskAssessment;
  /** Shown on the ticket when the position would open in Caution or Danger. Never a modal. */
  readonly highLeverageNotice: boolean;
  /** Fee on the size at the opening fill. */
  readonly fee: Decimal;
  readonly autoClose: AutoClose;
  /** Dollar result if the take profit is reached, before fees. */
  readonly takeProfitResult?: Decimal | undefined;
  /** Dollar result if the stop loss is reached, before fees. */
  readonly stopLossResult?: Decimal | undefined;
}

export function orderPreview(ticket: OrderTicket, amount: Decimal, rules: TradingRules): OrderPreview {
  const entry = referencePrice(ticket);
  const { margin, size } = marginAndSize(amount, ticket.amountMode, ticket.leverage);
  return {
    marketSymbol: ticket.market.symbol,
    direction: ticket.direction,
    kind: ticket.kind,
    margin,
    leverage: ticket.leverage,
    size,
    fee: TradingMath.fee(size, rules.feeRate),
    autoClose: ticket.autoClose,
    ...figuresAt(ticket.direction, margin, size, entry, ticket.autoClose, rules),
  };
}

/** The figures of an order that depend on the price it opens at. */
function figuresAt(direction: Direction, margin: Decimal, size: Decimal, entry: Decimal, autoClose: AutoClose, rules: TradingRules) {
  const liquidationPrice = liquidation(rules, direction, entry, margin, size).price;
  const distanceToLiquidation = TradingMath.distanceToLiquidation(direction, entry, liquidationPrice);
  const assessment = assessRisk({ distanceToLiquidation, bufferLeft: TradingMath.bufferLeft(direction, entry, entry, liquidationPrice) });
  const resultAt = (price: Decimal | undefined): Decimal | undefined =>
    price === undefined ? undefined : TradingMath.unrealisedPnLForSize(direction, size, entry, price);
  return {
    quantity: TradingMath.quantity(size, entry),
    entryPrice: entry,
    liquidationPrice,
    distanceToLiquidation,
    assessment,
    highLeverageNotice: assessment.state !== "safe",
    takeProfitResult: resultAt(autoClose.takeProfit),
    stopLossResult: resultAt(autoClose.stopLoss),
  };
}

/**
 * What the venue does with a market order at the price its answer finds: it opens at that price, better or worse, with
 * the margin and the size that were sent; or it does not, when the price has gone past the limit the order carries or
 * past one of its auto close prices. A limit order rests at its own price.
 */
export function fillAt(sent: OrderPreview, limitPrice: Decimal, marketPrice: Decimal, rules: TradingRules): OrderPreview | undefined {
  if (sent.kind.type === "limit") return sent;
  if (sent.direction === "long" ? marketPrice.greaterThan(limitPrice) : marketPrice.lessThan(limitPrice)) return undefined;
  const { direction, margin, size, autoClose } = sent;
  const opened = { ...sent, ...figuresAt(direction, margin, size, marketPrice, autoClose, rules) };
  const { issues } = checkAutoClose({ direction, referencePrice: marketPrice, liquidationPrice: opened.liquidationPrice, autoClose });
  return issues.length > 0 ? undefined : opened;
}

/** A reason a ticket or an auto close edit cannot go ahead. Each carries the figure its message needs. */
export type TicketIssue =
  | { readonly type: "aboveAvailable"; readonly available: Decimal }
  /** The margin fits and its opening fee does not: `needed` is both, in cents. */
  | { readonly type: "aboveAvailableWithFee"; readonly available: Decimal; readonly needed: Decimal }
  | { readonly type: "belowMinimum"; readonly minimumMargin: Decimal }
  | { readonly type: "leverageOutOfRange"; readonly maximum: number }
  | { readonly type: "limitPriceMissing" }
  /** The market is already past the limit: the order would open at once, at the worse of the two prices. */
  | { readonly type: "limitWrongSide"; readonly limitPrice: Decimal }
  /** The take profit is not beyond the reference price on the profitable side. */
  | { readonly type: "takeProfitWrongSide"; readonly referencePrice: Decimal }
  /** The stop loss is not between the reference price and the liquidation price: it would close at once. */
  | { readonly type: "stopLossWrongSide"; readonly referencePrice: Decimal }
  /** The position would be liquidated before the stop loss is reached. */
  | { readonly type: "stopLossBeyondLiquidation"; readonly liquidationPrice: Decimal };

/** Allowed, with a notice: what the order does to the money, before fees. */
export type AutoCloseNotice =
  /** A stop loss past the entry on the profitable side keeps about this much. */
  | { readonly type: "stopLossKeepsProfit"; readonly amount: Decimal }
  /** A take profit short of the entry closes at about this loss (negative). */
  | { readonly type: "takeProfitAtLoss"; readonly amount: Decimal };

export type TicketState =
  /** Nothing typed yet. */
  | { readonly type: "empty" }
  | { readonly type: "valid"; readonly preview: OrderPreview }
  /** The preview is still provided when it can be computed, so the screen keeps showing figures. */
  | { readonly type: "invalid"; readonly preview?: OrderPreview | undefined; readonly issues: readonly TicketIssue[] };

/**
 * Whether the market is already past a limit: a long waits for the price to come down to it, a short for it to come
 * up. Both prices are read as they are shown, so a limit at the price on screen is allowed.
 */
export function isLimitPassed(direction: Direction, limitPrice: Decimal, marketPrice: Decimal): boolean {
  const limit = rounded(limitPrice, priceScale(limitPrice));
  const market = rounded(marketPrice, priceScale(marketPrice));
  return direction === "long" ? limit.greaterThan(market) : limit.lessThan(market);
}

/** How far from the price shown a limit starts, on the side it waits on: room for an ordinary move. */
const LIMIT_START = exact("0.005");

/**
 * Where a limit price starts: 0.5% under the price shown for a long, 0.5% over it for a short, rounded away from it,
 * so it never starts closer than that or on the wrong side.
 */
export function limitStart(direction: Direction, marketPrice: Decimal): Decimal {
  const shown = rounded(marketPrice, priceScale(marketPrice));
  const start = settled(shown.times(direction === "long" ? ONE.minus(LIMIT_START) : ONE.plus(LIMIT_START)));
  const away = direction === "long" ? Decimal.ROUND_FLOOR : Decimal.ROUND_CEIL;
  return start.toDecimalPlaces(priceScale(start, away), away);
}

export function evaluateTicket(ticket: OrderTicket, available: Decimal, rules: TradingRules): TicketState {
  const amount = ticket.amount;
  if (amount === undefined || amount.lessThanOrEqualTo(0)) return { type: "empty" };

  if (ticket.kind.type === "limit" && ticket.kind.price.lessThanOrEqualTo(0)) {
    return { type: "invalid", issues: [{ type: "limitPriceMissing" }] };
  }
  if (!Number.isInteger(ticket.leverage) || ticket.leverage < 1 || ticket.leverage > ticket.market.maxLeverage) {
    return { type: "invalid", issues: [{ type: "leverageOutOfRange", maximum: ticket.market.maxLeverage }] };
  }

  const preview = orderPreview(ticket, amount, rules);
  const issues: TicketIssue[] = [];
  if (ticket.kind.type === "limit" && isLimitPassed(ticket.direction, ticket.kind.price, ticket.market.price)) {
    issues.push({ type: "limitWrongSide", limitPrice: ticket.kind.price });
  }
  if (preview.margin.greaterThan(available)) {
    issues.push({ type: "aboveAvailable", available });
  } else {
    const needed = preview.margin.plus(cents(preview.fee));
    if (needed.greaterThan(available)) issues.push({ type: "aboveAvailableWithFee", available, needed });
  }
  if (preview.margin.lessThan(rules.minimumMargin)) {
    issues.push({ type: "belowMinimum", minimumMargin: rules.minimumMargin });
  }
  issues.push(
    ...checkAutoClose({
      direction: preview.direction,
      referencePrice: preview.entryPrice,
      liquidationPrice: preview.liquidationPrice,
      autoClose: preview.autoClose,
    }).issues,
  );

  return issues.length === 0 ? { type: "valid", preview } : { type: "invalid", preview, issues };
}

export interface AutoCloseCheck {
  readonly direction: Direction;
  /** Mark for an open position or a market ticket, limit price for a limit ticket. Never the entry. */
  readonly referencePrice: Decimal;
  readonly liquidationPrice: Decimal;
  readonly autoClose: AutoClose;
  /** Entry and size, for the notices on an open position. */
  readonly entryPrice?: Decimal | undefined;
  readonly size?: Decimal | undefined;
}

/**
 * Take profit and stop loss rules. Long: Liq < SL < reference, TP > reference.
 * Short: reference < SL < Liq, TP < reference. A valid order past the entry gets a notice.
 */
export function checkAutoClose(check: AutoCloseCheck): { issues: TicketIssue[]; notices: AutoCloseNotice[] } {
  const { direction, referencePrice, liquidationPrice, autoClose } = check;
  const isLong = direction === "long";
  const { takeProfit, stopLoss } = autoClose;
  const issues: TicketIssue[] = [];

  if (takeProfit !== undefined) {
    const beyond = isLong ? takeProfit.greaterThan(referencePrice) : takeProfit.lessThan(referencePrice);
    if (!beyond) issues.push({ type: "takeProfitWrongSide", referencePrice });
  }
  if (stopLoss !== undefined) {
    const onLosingSide = isLong ? stopLoss.lessThan(referencePrice) : stopLoss.greaterThan(referencePrice);
    const beforeLiquidation = isLong ? stopLoss.greaterThan(liquidationPrice) : stopLoss.lessThan(liquidationPrice);
    if (!onLosingSide) {
      issues.push({ type: "stopLossWrongSide", referencePrice });
    } else if (!beforeLiquidation) {
      issues.push({ type: "stopLossBeyondLiquidation", liquidationPrice });
    }
  }

  const notices: AutoCloseNotice[] = [];
  const { entryPrice, size } = check;
  if (issues.length === 0 && entryPrice !== undefined && size !== undefined) {
    const resultAt = (price: Decimal) => TradingMath.unrealisedPnLForSize(direction, size, entryPrice, price);
    if (stopLoss !== undefined && (isLong ? stopLoss.greaterThan(entryPrice) : stopLoss.lessThan(entryPrice))) {
      notices.push({ type: "stopLossKeepsProfit", amount: resultAt(stopLoss) });
    }
    if (takeProfit !== undefined && (isLong ? takeProfit.lessThan(entryPrice) : takeProfit.greaterThan(entryPrice))) {
      notices.push({ type: "takeProfitAtLoss", amount: resultAt(takeProfit) });
    }
  }
  return { issues, notices };
}

/** Auto close on an open position: validated against the mark and the position's liquidation price. */
export function checkPositionAutoClose(
  snapshot: PositionSnapshot,
  autoClose: AutoClose,
): { issues: TicketIssue[]; notices: AutoCloseNotice[] } {
  return checkAutoClose({
    direction: snapshot.position.direction,
    referencePrice: snapshot.markPrice,
    liquidationPrice: snapshot.liquidationPrice,
    autoClose,
    entryPrice: snapshot.position.entryPrice,
    size: snapshot.position.size,
  });
}

/**
 * Leverage a new ticket opens at: the last leverage used on the market if it opens Safe
 * (18X or below under the demo rules), otherwise 3X.
 */
export function rememberedLeverage(lastLeverage: number | undefined, rules: TradingRules): number {
  if (lastLeverage === undefined || lastLeverage < 1) return DEFAULT_LEVERAGE;
  const distance = moveToLiquidation(rules, lastLeverage);
  return assessRisk({ distanceToLiquidation: distance, bufferLeft: ONE }).state === "safe"
    ? lastLeverage
    : DEFAULT_LEVERAGE;
}
