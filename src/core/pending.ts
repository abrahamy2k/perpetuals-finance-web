import type { DemoAccount } from "./account";
import { addMarginTo, cancelLimit, closePosition, credit, debit, openPosition, placeLimit } from "./account";
import type { Decimal } from "./decimal";
import { ONE, ZERO, cents, exact } from "./decimal";
import { dollars, effectiveLeverage } from "./format";
import type { CashRow } from "./ledger";
import { addFundsRow, closeCash, closedRow, limitCancelledRow, limitPlacedRow, marginAddedRow, openedRow, sentRow } from "./ledger";
import { closeEstimate, snapshot } from "./position";
import type { OrderPreview } from "./ticket";
import type { RulesSource } from "./rulesByMarket";
import { rulesOf } from "./rulesByMarket";
import type { Direction, Position } from "./types";

/**
 * Writes whose outcome is unknown. A write that gets no answer belongs to
 * the account, not to the sheet that sent it: it holds what its fill would take, it shows where the copy
 * says it will, it blocks a repeat of itself, and it resolves by its client order ID to filled, rejected
 * or not sent. Pure functions, mirrored by the Swift core and held to the `pendingWrite` vectors.
 */

export type PendingKind = "open" | "limit" | "close" | "addMargin" | "cancel" | "send" | "addFunds";
export type PendingOutcome = "filled" | "rejected" | "notSent";
export type PendingStatus = "checking" | "stillChecking";

interface PendingBase {
  /** The client order ID: a repeat of the same request is never a second order. */
  readonly id: string;
  /** When the write reached Unknown, in ms. */
  readonly startedAt: number;
  /** What left available while the outcome is unknown, in cents. */
  readonly held: Decimal;
  readonly status: PendingStatus;
  /** What a close, added margin or a cancel is about, kept because it can end before the answer comes. */
  readonly subject?: PendingSubject | undefined;
}

export interface PendingSubject {
  readonly marketSymbol: string;
  readonly direction: Direction;
  /** Effective leverage of the position, or the order's own. */
  readonly leverage: Decimal;
}

export type PendingWrite = PendingBase &
  (
    | { readonly kind: "open" | "limit"; readonly preview: OrderPreview }
    | { readonly kind: "close"; readonly positionId: string; readonly share: Decimal; readonly markPrice: Decimal; readonly returned: Decimal }
    | { readonly kind: "addMargin"; readonly positionId: string; readonly amount: Decimal }
    | { readonly kind: "cancel"; readonly orderId: string; readonly amount: Decimal }
    | { readonly kind: "send"; readonly amount: Decimal; readonly fee: Decimal; readonly address: string }
    | { readonly kind: "addFunds"; readonly amount: Decimal }
  );

/** A pending write before it holds anything: what was sent. */
export type PendingRequest =
  | { readonly kind: "open" | "limit"; readonly preview: OrderPreview }
  | { readonly kind: "close"; readonly positionId: string; readonly share: Decimal; readonly markPrice: Decimal; readonly returned: Decimal }
  | { readonly kind: "addMargin"; readonly positionId: string; readonly amount: Decimal }
  | { readonly kind: "cancel"; readonly orderId: string; readonly amount: Decimal }
  | { readonly kind: "send"; readonly amount: Decimal; readonly fee: Decimal; readonly address: string }
  | { readonly kind: "addFunds"; readonly amount: Decimal };

/**
 * What the fill would take from available: an open its margin and its fee in cents, a limit its margin,
 * add margin the amount, a send the amount and the network fee. Close, cancel and add funds hold nothing.
 */
export function heldFor(request: PendingRequest): Decimal {
  switch (request.kind) {
    case "open":
      return request.preview.margin.plus(cents(request.preview.fee));
    case "limit":
      return request.preview.margin;
    case "addMargin":
      return request.amount;
    case "send":
      return request.amount.plus(request.fee);
    default:
      return ZERO;
  }
}

function subjectOfPosition({ marketSymbol, direction, size, margin }: Position): PendingSubject {
  return { marketSymbol, direction, leverage: size.dividedBy(margin) };
}

function subjectOf(account: DemoAccount, request: PendingRequest): PendingSubject | undefined {
  if (request.kind === "close" || request.kind === "addMargin") {
    const position = account.positions.find((p) => p.id === request.positionId);
    return position && subjectOfPosition(position);
  }
  if (request.kind === "cancel") {
    const order = account.orders.find((o) => o.id === request.orderId)?.preview;
    return order && { marketSymbol: order.marketSymbol, direction: order.direction, leverage: exact(String(order.leverage)) };
  }
  return undefined;
}

/** Everything pending writes hold: out of available, still part of equity. */
export function heldWhileChecking(account: Pick<DemoAccount, "pending">): Decimal {
  return (account.pending ?? []).reduce((sum, p) => sum.plus(p.held), ZERO);
}

/**
 * The write reached Unknown: it joins the account and holds what its fill would take. `position` names what it is
 * about when that has already ended.
 */
export function holdPending(account: DemoAccount, request: PendingRequest, id: string, startedAt: number, position?: Position): DemoAccount {
  const held = heldFor(request);
  const subject = subjectOf(account, request) ?? (position && subjectOfPosition(position));
  const pending = { ...request, id, startedAt, held, status: "checking", subject } as PendingWrite;
  return { ...account, available: account.available.minus(held), pending: [...(account.pending ?? []), pending] };
}

/** Sixty seconds of unanswered lookups: the item says so and the hold stays. */
export function markStillChecking(account: DemoAccount, id: string): DemoAccount {
  return { ...account, pending: (account.pending ?? []).map((p) => (p.id === id ? { ...p, status: "stillChecking" as const } : p)) };
}

/**
 * The outcome is known. The hold goes back to available, then a filled write applies as if it had been
 * answered at once (an open becomes a position with `positionId`, a send leaves, funds arrive).
 */
export function resolvePending(
  account: DemoAccount,
  id: string,
  outcome: PendingOutcome,
  rules: RulesSource,
  positionId: string = id,
): { readonly account: DemoAccount; readonly pending: PendingWrite } | undefined {
  const pending = (account.pending ?? []).find((p) => p.id === id);
  if (!pending) return undefined;
  let next: DemoAccount = {
    ...account,
    available: account.available.plus(pending.held),
    pending: (account.pending ?? []).filter((p) => p.id !== id),
  };
  if (outcome !== "filled") return { account: next, pending };
  switch (pending.kind) {
    case "open":
      next = openPosition(next, pending.preview, positionId);
      break;
    case "limit":
      next = placeLimit(next, pending.preview, positionId);
      break;
    case "close": {
      const position = next.positions.find((p) => p.id === pending.positionId);
      if (position) next = closePosition(next, position.id, pending.share, pending.markPrice, rulesOf(rules, position.marketSymbol))?.account ?? next;
      break;
    }
    case "addMargin":
      next = addMarginTo(next, pending.positionId, pending.amount);
      break;
    case "cancel":
      next = cancelLimit(next, pending.orderId);
      break;
    case "send":
      next = debit(next, pending.amount.plus(pending.fee));
      break;
    case "addFunds":
      next = credit(next, pending.amount);
      break;
  }
  return { account: next, pending };
}

/**
 * The Wallet row of a write that cleared as filled: the change in available it made, so a late answer is
 * explained as an immediate one is. `before` is the account that still held the write. Undefined when there was
 * nothing left to act on (the order filled first, the position ended), because then available did not move.
 * An open's reward is a row of its own (`rewardFor`).
 */
export function resolvedRow(before: DemoAccount, pending: PendingWrite, source: RulesSource): CashRow | undefined {
  switch (pending.kind) {
    case "open":
      return openedRow(pending.preview);
    case "limit":
      return limitPlacedRow(pending.preview);
    case "close": {
      const position = before.positions.find((p) => p.id === pending.positionId);
      if (!position) return undefined;
      const rules = rulesOf(source, position.marketSymbol);
      return closedRow(pending.share, closeCash(position, closeEstimate(snapshot(position, pending.markPrice, rules), pending.share, rules), rules));
    }
    case "addMargin":
      return before.positions.some((p) => p.id === pending.positionId) ? marginAddedRow(pending.amount) : undefined;
    case "cancel": {
      const order = before.orders.find((o) => o.id === pending.orderId);
      return order ? limitCancelledRow(order.preview) : undefined;
    }
    case "send":
      return sentRow(pending.amount, pending.fee);
    case "addFunds":
      return addFundsRow(pending.amount);
  }
}

/** The position or the order ended while the write was unknown, so no answer can change anything. */
export function nothingLeft(before: Pick<DemoAccount, "positions" | "orders">, pending: PendingWrite): boolean {
  if (pending.kind === "close" || pending.kind === "addMargin") return !before.positions.some((p) => p.id === pending.positionId);
  if (pending.kind === "cancel") return !before.orders.some((o) => o.id === pending.orderId);
  return false;
}

/** What a resolution tells the person: a history row, and one banner. Never money that did not move. */
export interface ResolutionReport {
  readonly banner?: PendingBanner | undefined;
  /** The Wallet row of a write that went through. */
  readonly row?: CashRow | undefined;
  /** The title of the $0.00 history row of one that did not. */
  readonly notCompleted?: string | undefined;
  /** The position or order ended first: its own rows say what was charged. */
  readonly endedFirst?: boolean | undefined;
}

/**
 * `before` is the account that still held the write. With nothing left to act on, a close says nothing, because
 * the ending was already announced; added margin comes back, and a cancel says the order filled first.
 */
export function resolutionReport(before: DemoAccount, pending: PendingWrite, outcome: PendingOutcome, rules: RulesSource): ResolutionReport {
  if (nothingLeft(before, pending)) {
    if (pending.kind === "close") return {};
    const name = pending.subject ? `${base(pending.subject.marketSymbol)} ${pending.kind === "cancel" ? "limit " : ""}${pending.subject.direction}` : pending.kind === "cancel" ? "order" : "position";
    const text =
      pending.kind === "cancel"
        ? `Not cancelled. Your ${name} filled first.`
        : `Margin not added. Your ${name} ended first. ${dollars(pending.held)} back to available.`;
    return { banner: { kind: "outcome", text }, notCompleted: notCompletedTitle(pending, "rejected"), endedFirst: true };
  }
  const banner = pendingBanner(pending, outcome);
  return outcome === "filled" ? { banner, row: resolvedRow(before, pending, rules) } : { banner, notCompleted: notCompletedTitle(pending, outcome) };
}

/** The history title of a write that did not go through. */
export function notCompletedTitle(pending: PendingWrite, outcome: Exclude<PendingOutcome, "filled">): string {
  const sent = outcome === "notSent";
  switch (pending.kind) {
    case "open":
    case "limit":
      return `${pending.preview.direction === "long" ? "Long" : "Short"} not ${sent ? "sent" : "placed"}`;
    case "close":
      return sent ? "Close not sent" : "Close not done";
    case "addMargin":
      return sent ? "Margin not sent" : "Margin not added";
    case "cancel":
      return sent ? "Cancel not sent" : "Cancel not done";
    case "send":
      return sent ? "Send not sent" : "Send not accepted";
    case "addFunds":
      return "Add funds not done";
  }
}

/** "SOL-USD 5X": the market and leverage a close, added margin or a cancel is about. */
export function subjectDetail(subject: PendingSubject): string {
  return `${subject.marketSymbol} ${effectiveLeverage(subject.leverage)}`;
}

// ---------- resolution by the client order ID ----------

export interface ResolutionRules {
  /** The venue drops an order it has not filled this long after submit, so no record past it means not sent. */
  readonly expiryMs: number;
  readonly lookupEveryMs: number;
  /** Lookups unanswered this long: Still checking. */
  readonly stillCheckingAfterMs: number;
  readonly slowLookupEveryMs: number;
}

export const RESOLUTION_RULES: ResolutionRules = { expiryMs: 30_000, lookupEveryMs: 2_000, stillCheckingAfterMs: 60_000, slowLookupEveryMs: 10_000 };

/** One lookup by the client order ID and what came back. `noAnswer`: the lookup itself failed (offline). */
export interface Lookup {
  readonly at: number;
  readonly answer: "found" | "refused" | "noRecord" | "noAnswer";
}

export interface Resolution {
  readonly status: PendingOutcome | "checking" | "stillChecking";
  /** When the status was reached. */
  readonly at: number;
  /** How often the core asks while it is not resolved. */
  readonly lookupEveryMs: number | undefined;
}

/** Reads the lookups in time order: the first answer that settles it wins (found, refused, or no record after the expiry). */
export function resolveByLookups(submittedAt: number, unknownAt: number, lookups: readonly Lookup[], rules: ResolutionRules = RESOLUTION_RULES): Resolution {
  let lastAnswer = unknownAt;
  let status: Resolution = { status: "checking", at: unknownAt, lookupEveryMs: rules.lookupEveryMs };
  for (const lookup of [...lookups].sort((a, b) => a.at - b.at)) {
    if (lookup.answer === "found") return { status: "filled", at: lookup.at, lookupEveryMs: undefined };
    if (lookup.answer === "refused") return { status: "rejected", at: lookup.at, lookupEveryMs: undefined };
    if (lookup.answer === "noRecord") {
      lastAnswer = lookup.at;
      if (lookup.at - submittedAt >= rules.expiryMs) return { status: "notSent", at: lookup.at, lookupEveryMs: undefined };
      continue;
    }
    if (status.status === "checking" && lookup.at - lastAnswer >= rules.stillCheckingAfterMs) {
      status = { status: "stillChecking", at: lookup.at, lookupEveryMs: rules.slowLookupEveryMs };
    }
  }
  return status;
}

// ---------- duplicates ----------

export type DuplicateCandidate =
  | { readonly kind: "order"; readonly marketSymbol: string; readonly direction: Direction; readonly orderType: "market" | "limit"; readonly margin: Decimal; readonly leverage: number }
  | { readonly kind: "positionWrite"; readonly positionId: string }
  | { readonly kind: "send"; readonly amount: Decimal; readonly address: string };

export type DuplicateVerdict = "blocked" | "warned" | "none";

/** The same write is blocked; another order in the same market and side is allowed with a warning. */
export function duplicateCheck(pending: readonly PendingWrite[], candidate: DuplicateCandidate): DuplicateVerdict {
  let verdict: DuplicateVerdict = "none";
  for (const p of pending) {
    if (candidate.kind === "positionWrite") {
      if ((p.kind === "close" || p.kind === "addMargin") && p.positionId === candidate.positionId) return "blocked";
    } else if (candidate.kind === "send") {
      if (p.kind === "send" && p.amount.equals(candidate.amount) && p.address.toLowerCase() === candidate.address.toLowerCase()) return "blocked";
    } else if (p.kind === "open" || p.kind === "limit") {
      const same = p.preview.marketSymbol === candidate.marketSymbol && p.preview.direction === candidate.direction;
      if (!same) continue;
      const orderType = p.kind === "limit" ? "limit" : "market";
      if (orderType === candidate.orderType && p.preview.margin.equals(candidate.margin) && p.preview.leverage === candidate.leverage) return "blocked";
      verdict = "warned";
    }
  }
  return verdict;
}

// ---------- copy ----------

const base = (symbol: string) => symbol.replace(/-USD$/, "");

/** The ticket's notice for a duplicate order. */
export function duplicateNotice(verdict: DuplicateVerdict, asset: string, direction: Direction): string | undefined {
  if (verdict === "blocked") return `Your ${asset} ${direction} is still being checked. Wait for it.`;
  if (verdict === "warned") return `Your ${asset} ${direction} is still being checked. If it opened, this opens another.`;
  return undefined;
}

/** The Send notice for a blocked repeat. */
export function duplicateSendNotice(amount: Decimal, shortAddress: string): string {
  return `Your ${dollars(amount)} send to ${shortAddress} is still being checked. Wait for it.`;
}

export interface PendingBanner {
  readonly kind: "confirmation" | "outcome";
  readonly text: string;
}

const percent = (share: Decimal) => `${share.times(100).toDecimalPlaces(0).toString()}%`;

/** The bottom banner when a pending write resolves; `kind` picks the glyph (confirmation or outcome). */
export function pendingBanner(pending: PendingWrite, outcome: PendingOutcome): PendingBanner {
  const back = `${dollars(pending.held)} back to available.`;
  if (outcome === "filled") {
    let text: string;
    switch (pending.kind) {
      case "open":
        text = `${base(pending.preview.marketSymbol)} ${pending.preview.direction} opened after a delay.`;
        break;
      case "limit":
        text = `${base(pending.preview.marketSymbol)} limit ${pending.preview.direction} placed after a delay.`;
        break;
      case "close":
        text = `Closed${pending.share.greaterThanOrEqualTo(ONE) ? "" : ` ${percent(pending.share)}`} after a delay. ${dollars(pending.returned)} back to available.`;
        break;
      case "addMargin":
        text = `${dollars(pending.amount)} added after a delay.`;
        break;
      case "cancel":
        text = `Order cancelled after a delay. ${dollars(pending.amount)} back to available.`;
        break;
      case "send":
        text = `${dollars(pending.amount)} sent after a delay.`;
        break;
      case "addFunds":
        text = `${dollars(pending.amount)} added after a delay.`;
        break;
    }
    return { kind: "confirmation", text };
  }
  const notSent = outcome === "notSent";
  let text: string;
  switch (pending.kind) {
    case "open":
      text = `${base(pending.preview.marketSymbol)} ${pending.preview.direction} not ${notSent ? "sent" : "placed"}. ${back}`;
      break;
    case "limit":
      text = `${base(pending.preview.marketSymbol)} limit ${pending.preview.direction} not ${notSent ? "sent" : "placed"}. ${back}`;
      break;
    case "close":
      text = notSent ? "Close not sent. Your position is unchanged." : "Not closed. Your position is unchanged.";
      break;
    case "addMargin":
      text = `Margin not ${notSent ? "sent" : "added"}. ${back}`;
      break;
    case "cancel":
      text = notSent ? "Cancel not sent. Your order is still open." : "Not cancelled. Your order is still open.";
      break;
    case "send":
      text = `USDC not sent. ${back}`;
      break;
    case "addFunds":
      text = "Funds not added.";
      break;
  }
  return { kind: "outcome", text };
}

/** Pending item lines: Positions for orders, the position's third line for a close or margin, Wallet for money. */
export function pendingLines(pending: PendingWrite, leverageText?: string): { readonly title: string; readonly detail: string; readonly trailing: string } {
  const still = pending.status === "stillChecking";
  switch (pending.kind) {
    case "open":
    case "limit": {
      const side = pending.preview.direction === "long" ? "Long" : "Short";
      const what = pending.kind === "limit" ? "this limit order" : "this order";
      return {
        title: `${pending.preview.marketSymbol} ${side} ${leverageText ?? `${pending.preview.leverage}X`}`,
        detail: still ? "Still checking. Do not place it again." : `Checking ${what} · ${dollars(pending.held)} held`,
        trailing: "Pending",
      };
    }
    case "close":
      return { title: "", detail: `Checking your ${pending.share.greaterThanOrEqualTo(ONE) ? "" : `${percent(pending.share)} `}close`, trailing: "Pending" };
    case "addMargin":
      return { title: "", detail: `Checking ${dollars(pending.amount)} of margin`, trailing: "Pending" };
    case "cancel":
      return { title: "", detail: "Checking your cancel", trailing: "Pending" };
    case "send":
      return { title: "Sending USDC", detail: "Checking", trailing: `−${dollars(pending.held)}` };
    case "addFunds":
      return { title: "Adding USDC", detail: "USDC · Checking", trailing: `+${dollars(pending.amount)}` };
  }
}
