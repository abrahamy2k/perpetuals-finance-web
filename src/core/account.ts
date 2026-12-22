import type { Decimal } from "./decimal";
import { ONE, ZERO, cents } from "./decimal";
import type { CloseEstimate } from "./position";
import { canClose, closeEstimate, snapshot } from "./position";
import { closeCash } from "./ledger";
import type { PendingWrite } from "./pending";
import type { RewardPayment } from "./rewards";
import { payReward } from "./rewards";
import type { OrderPreview } from "./ticket";
import type { Trigger } from "./triggers";
import { checkTrigger } from "./triggers";
import type { RulesSource } from "./rulesByMarket";
import { rulesOf } from "./rulesByMarket";
import type { AutoClose, Position, TradingRules } from "./types";

/**
 * The demo account as a visit changes it: opens, limit orders, closes, added margin, funds and sends.
 * Every balance moves in cents (fees, results and returns are settled before they touch available).
 * Pure functions: each returns the next account and what happened. Mirrors `DemoAccount` in the Swift
 * core; both are held to the `demoAccount` scenarios in the shared vectors.
 */

/** A limit order resting until the mark reaches its price. Its margin is reserved from available. */
export interface RestingOrder {
  readonly id: string;
  readonly preview: OrderPreview;
}

export interface DemoAccount {
  readonly available: Decimal;
  readonly positions: readonly Position[];
  readonly orders: readonly RestingOrder[];
  /** Writes whose outcome is unknown, each holding what its fill would take (src/core/pending.ts). */
  readonly pending?: readonly PendingWrite[] | undefined;
  /** Rewards already paid, in the order they were earned (src/core/rewards.ts). None at the start of a visit. */
  readonly rewards?: readonly RewardPayment[] | undefined;
}

/** How a position that is gone ended. */
export interface Ending {
  readonly positionId: string;
  readonly position: Position;
  readonly kind: "closed" | "takeProfit" | "stopLoss" | "liquidated";
  /** Result after fees, in cents (gross − open fee − close fee); minus the margin for a liquidation. */
  readonly result: Decimal;
  /** What went back to available, in cents. */
  readonly returned: Decimal;
  readonly price: Decimal;
}

export function positionFrom(preview: OrderPreview, id: string): Position {
  return {
    id,
    marketSymbol: preview.marketSymbol,
    direction: preview.direction,
    leverage: preview.leverage,
    margin: preview.margin,
    size: preview.size,
    entryPrice: preview.entryPrice,
    autoClose: preview.autoClose,
  };
}

/** Margin held by resting limits: out of available, still part of equity. */
export function reservedForOrders(account: Pick<DemoAccount, "orders">): Decimal {
  return account.orders.reduce((sum, order) => sum.plus(order.preview.margin), ZERO);
}

/** A filled market order: margin and the fee in cents leave available, then an unpaid reward for its market arrives. */
export function openPosition(account: DemoAccount, preview: OrderPreview, id: string): DemoAccount {
  const opened: DemoAccount = {
    ...account,
    available: account.available.minus(preview.margin).minus(cents(preview.fee)),
    positions: [...account.positions, positionFrom(preview, id)],
  };
  return payReward(opened, preview.marketSymbol, id);
}

/** A placed limit reserves its margin; the fee is charged, and a reward paid, at the fill. */
export function placeLimit(account: DemoAccount, preview: OrderPreview, id: string): DemoAccount {
  return { ...account, available: account.available.minus(preview.margin), orders: [...account.orders, { id, preview }] };
}

/** Cancelling returns the reserved margin. */
export function cancelLimit(account: DemoAccount, orderId: string): DemoAccount {
  const order = account.orders.find((o) => o.id === orderId);
  if (!order) return account;
  return { ...account, available: account.available.plus(order.preview.margin), orders: account.orders.filter((o) => o.id !== orderId) };
}

/**
 * Closes a share at the mark. The margin share plus the net result return to available, in cents; the
 * rest stays open with the same liquidation price. Undefined when the share would leave too little margin.
 */
export function closePosition(
  account: DemoAccount,
  positionId: string,
  share: Decimal,
  markPrice: Decimal,
  rules: TradingRules,
): { readonly account: DemoAccount; readonly estimate: CloseEstimate; readonly returned: Decimal; readonly ending?: Ending | undefined } | undefined {
  const position = account.positions.find((p) => p.id === positionId);
  if (!position) return undefined;
  const estimate = closeEstimate(snapshot(position, markPrice, rules), share, rules);
  if (!canClose(position.margin, estimate.share, rules)) return undefined;
  // Settled in cents (src/core/ledger.ts): the closed margin, plus gross, minus this close's fee.
  const cash = closeCash(position, estimate, rules);
  const returned = cash.returned;
  const all = estimate.share.greaterThanOrEqualTo(ONE);
  const positions = all
    ? account.positions.filter((p) => p.id !== positionId)
    : account.positions.map((p) => (p.id === positionId ? { ...p, margin: estimate.remaining.margin, size: estimate.remaining.size } : p));
  const ending: Ending | undefined = all
    ? { positionId, position, kind: "closed", result: cash.result, returned, price: markPrice }
    : undefined;
  return { account: { ...account, available: account.available.plus(returned), positions }, estimate, returned, ending };
}

/** Adds margin from available. Size is unchanged; the liquidation price moves away. */
export function addMarginTo(account: DemoAccount, positionId: string, amount: Decimal): DemoAccount {
  const position = account.positions.find((p) => p.id === positionId);
  if (!position || amount.lessThanOrEqualTo(0) || amount.greaterThan(account.available) || position.margin.plus(amount).greaterThan(position.size)) {
    return account;
  }
  return {
    ...account,
    available: account.available.minus(amount),
    positions: account.positions.map((p) => (p.id === positionId ? { ...p, margin: p.margin.plus(amount) } : p)),
  };
}

export function setAutoClose(account: DemoAccount, positionId: string, autoClose: AutoClose): DemoAccount {
  return { ...account, positions: account.positions.map((p) => (p.id === positionId ? { ...p, autoClose } : p)) };
}

/** Simulated USDC in. */
export function credit(account: DemoAccount, amount: Decimal): DemoAccount {
  return { ...account, available: account.available.plus(amount) };
}

/** Money out: a send's total (amount plus the network fee). */
export function debit(account: DemoAccount, amount: Decimal): DemoAccount {
  return { ...account, available: account.available.minus(amount) };
}

/**
 * A liquidation found after the fact: the candles of a gap show the mark reached the line while prices were
 * delayed. The margin is lost at the liquidation price, as when it is seen live.
 */
export function liquidateAt(account: DemoAccount, positionId: string, price: Decimal): { readonly account: DemoAccount; readonly ending: Ending } | undefined {
  const position = account.positions.find((p) => p.id === positionId);
  if (!position) return undefined;
  return {
    account: { ...account, positions: account.positions.filter((p) => p.id !== positionId) },
    ending: { positionId, position, kind: "liquidated", result: position.margin.negated(), returned: ZERO, price },
  };
}

export interface MarkEvents {
  /** Orders that filled, with the position each became. */
  readonly filled: ReadonlyArray<{ readonly order: RestingOrder; readonly positionId: string }>;
  readonly endings: readonly Ending[];
}

/**
 * Applies new marks. A limit fills when the mark reaches its price (long at or below, short at or
 * above), charges its fee and pays its market's reward then, in the order placed; then every position checks liquidation first, then its stop loss and
 * take profit (src/core/triggers.ts). A liquidation loses the margin and nothing else.
 */
export function applyMarks(
  account: DemoAccount,
  marks: ReadonlyMap<string, Decimal>,
  rulesSource: RulesSource,
  nextId: () => string,
): { readonly account: DemoAccount; readonly events: MarkEvents } {
  let next = account;
  const filled: Array<{ order: RestingOrder; positionId: string }> = [];
  for (const order of account.orders) {
    const mark = marks.get(order.preview.marketSymbol);
    if (!mark) continue;
    const reached = order.preview.direction === "long" ? mark.lessThanOrEqualTo(order.preview.entryPrice) : mark.greaterThanOrEqualTo(order.preview.entryPrice);
    if (!reached) continue;
    const positionId = nextId();
    const opened: DemoAccount = {
      ...next,
      orders: next.orders.filter((o) => o.id !== order.id),
      available: next.available.minus(cents(order.preview.fee)),
      positions: [...next.positions, positionFrom(order.preview, positionId)],
    };
    next = payReward(opened, order.preview.marketSymbol, positionId);
    filled.push({ order, positionId });
  }
  const endings: Ending[] = [];
  for (const position of next.positions) {
    const mark = marks.get(position.marketSymbol);
    const rules = rulesOf(rulesSource, position.marketSymbol);
    const trigger: Trigger | undefined = mark ? checkTrigger(position, mark, rules) : undefined;
    if (!trigger) continue;
    if (trigger.type === "liquidated") {
      endings.push({ positionId: position.id, position, kind: "liquidated", result: position.margin.negated(), returned: ZERO, price: trigger.price });
    } else {
      const cash = closeCash(position, trigger.estimate, rules);
      endings.push({ positionId: position.id, position, kind: trigger.type, result: cash.result, returned: cash.returned, price: trigger.price });
    }
  }
  if (endings.length > 0) {
    const gone = new Set(endings.map((e) => e.positionId));
    next = {
      ...next,
      positions: next.positions.filter((p) => !gone.has(p.id)),
      available: endings.reduce((sum, e) => sum.plus(e.returned), next.available),
    };
  }
  return { account: next, events: { filled, endings } };
}
