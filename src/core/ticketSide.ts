import type { OrderTicket } from "./ticket";
import type { Direction } from "./types";

/**
 * Switching side on the ticket (flows.md §5 B, v2.5): amount, leverage and order type stay; liquidation,
 * distance, state and the second position count recompute for the new side. Auto close prices belong to
 * one side, so a set Auto close is cleared and the ticket says so.
 */
export function switchSide(ticket: OrderTicket, side: Direction): { readonly ticket: OrderTicket; readonly notice: string | undefined } {
  if (side === ticket.direction) return { ticket, notice: undefined };
  const hadAutoClose = ticket.autoClose.takeProfit !== undefined || ticket.autoClose.stopLoss !== undefined;
  return {
    ticket: { ...ticket, direction: side, autoClose: {} },
    notice: hadAutoClose ? `Auto close cleared. Set it again for this ${side}.` : undefined,
  };
}

/** Open positions in one market and side, for the second position notice. */
export function openCount(sides: ReadonlyMap<string, number>, marketSymbol: string, side: Direction): number {
  return sides.get(`${marketSymbol}:${side}`) ?? 0;
}
