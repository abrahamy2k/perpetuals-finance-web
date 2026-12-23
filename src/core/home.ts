import type { Decimal } from "./decimal";
import { dollars, liquidationPrice, price } from "./format";
import type { Ending } from "./account";
import type { RiskState } from "./risk";
import type { Direction } from "./types";

/**
 * Home's one risk line and what may take its slot: a position in Danger,
 * then an unseen away event, then Caution. While prices are delayed the line says so and its action
 * becomes a chevron: the whole line opens the position, because writes are paused.
 */

/** A position the system ended while the person was elsewhere. */
export interface AwayEvent {
  readonly positionId: string;
  readonly marketSymbol: string;
  readonly direction: Direction;
  readonly kind: "liquidated" | "takeProfit" | "stopLoss";
  readonly price: Decimal;
  readonly returned: Decimal;
  readonly at: number;
  readonly seen: boolean;
}

/** An event stays on Home until View, or for 24 hours. */
export const AWAY_EVENT_HOLD_MS = 24 * 3_600_000;

export function awayEventFrom(ending: Ending, at: number): AwayEvent | undefined {
  if (ending.kind === "closed") return undefined;
  return {
    positionId: ending.positionId,
    marketSymbol: ending.position.marketSymbol,
    direction: ending.position.direction,
    kind: ending.kind,
    price: ending.price,
    returned: ending.returned,
    at,
    seen: false,
  };
}

export function isUnseen(event: AwayEvent, now: number): boolean {
  return !event.seen && now - event.at < AWAY_EVENT_HOLD_MS;
}

const asset = (symbol: string) => symbol.replace(/-USD$/, "");

/** The bottom banner, anywhere but that position's own detail. */
export function awayBanner(event: AwayEvent): string {
  if (event.kind === "liquidated") {
    return `${asset(event.marketSymbol)} ${event.direction} liquidated at ${liquidationPrice(event.price, event.direction)}. Its margin is lost.`;
  }
  return `${asset(event.marketSymbol)} ${event.kind === "takeProfit" ? "take profit" : "stop loss"} filled at ${price(event.price)}. ${dollars(event.returned)} back to available.`;
}

/** The Home line, without its "View" action (drawn as a link). */
export function awayHomeLine(events: readonly AwayEvent[]): string {
  if (events.length > 1) return `${events.length} positions closed`;
  const event = events[0];
  if (!event) return "";
  if (event.kind === "liquidated") return `${asset(event.marketSymbol)} liquidated · margin lost`;
  const what = event.kind === "takeProfit" ? "take profit filled" : "stop loss filled";
  return `${asset(event.marketSymbol)} ${what} · ${dollars(event.returned)} back`;
}

/** The While you were away card: what happened to the one, or how many ended. */
export function awayCardText(events: readonly AwayEvent[]): string {
  const [event] = events;
  if (!event) return "";
  return events.length > 1 ? `${events.length} positions closed while you were away.` : awayBanner(event);
}

export type HomeAction = "addFunds" | "send" | "trade";

/** Home's actions follow total equity, the balance Home shows: with none, only Add funds makes sense. */
export function homeActions(equity: Decimal): readonly HomeAction[] {
  return equity.greaterThan(0) ? ["addFunds", "send", "trade"] : ["addFunds"];
}

/** The caption under total equity, whenever there is equity, so it can read "$0.00 available". */
export function homeCaption(equity: Decimal, available: Decimal): string | undefined {
  return equity.greaterThan(0) ? `${dollars(available)} available` : undefined;
}

/** The away card's link says "View"; its accessible name says what opens. */
export function awayCardLinkName(count: number): string {
  return count > 1 ? "View positions" : "View position";
}

export type HomeSlot =
  | { readonly kind: "danger" | "caution"; readonly positionId: string }
  | { readonly kind: "away"; readonly events: readonly AwayEvent[] }
  | { readonly kind: "none" };

/** One line at most: Danger, then an unseen away event, then Caution. */
export function homeSlot(
  riskiest: { readonly positionId: string; readonly state: RiskState } | undefined,
  events: readonly AwayEvent[],
  now: number,
): HomeSlot {
  if (riskiest?.state === "danger") return { kind: "danger", positionId: riskiest.positionId };
  const unseen = events.filter((e) => isUnseen(e, now));
  if (unseen.length > 0) return { kind: "away", events: unseen };
  if (riskiest?.state === "caution") return { kind: "caution", positionId: riskiest.positionId };
  return { kind: "none" };
}

/**
 * Whether Home reads as delayed: a market the account uses (an open position or a resting order) is Stale,
 * or the feed failed. The age is the oldest reading the equity uses.
 */
export function homeDelayed(
  usedSymbols: readonly string[],
  isStale: (symbol: string) => boolean,
  feedError: boolean,
  lastUpdate: (symbol: string) => number | undefined,
  now: number,
): { readonly delayed: boolean; readonly ageMs: number | undefined } {
  const delayed = feedError || usedSymbols.some(isStale);
  if (!delayed) return { delayed: false, ageMs: undefined };
  const times = usedSymbols.map(lastUpdate).filter((t): t is number => t !== undefined);
  return { delayed: true, ageMs: times.length > 0 ? now - Math.min(...times) : undefined };
}

/** The risk line's text: "DOGE 1.5% to liquidation", with ", delayed" while prices are delayed. */
export function homeRiskText(ticker: string, distance: string, delayed: boolean): string {
  return `${ticker} ${distance} to liquidation${delayed ? ", delayed" : ""}`;
}

/** What the line's action is: the word, or a chevron while delayed (the whole line opens the position). */
export function homeRiskAction(state: "danger" | "caution", delayed: boolean): "Add margin" | "View" | "chevron" {
  if (delayed) return "chevron";
  return state === "danger" ? "Add margin" : "View";
}
