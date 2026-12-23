import type { Decimal } from "@/core/decimal";
import { dollars, liquidationPrice, price, signedDollars } from "@/core/format";

/** How a position ended, as its last screen tells it. */
export interface ClosedSummary {
  readonly marketSymbol: string;
  readonly direction: "long" | "short";
  /** How it ended: closed by the person, by its auto close, or liquidated on the mark. */
  readonly kind: "closed" | "takeProfit" | "stopLoss" | "liquidated";
  readonly result: Decimal;
  readonly returned: Decimal;
  /** The fill price for an auto close, the liquidation price for a liquidation. */
  readonly price?: Decimal | undefined;
  readonly margin: Decimal;
  /** A liquidation the candles of a gap showed, once prices were back. */
  readonly whileDelayed?: boolean | undefined;
}

/** What every ending says: its title, one figure with the two lines beside it, and the rows under them. */
export interface EndingWords {
  readonly title: string;
  readonly figure: string;
  readonly tone: "gain" | "loss" | "plain" | "quiet";
  readonly lines: readonly [string, string];
  readonly rows: readonly (readonly [term: string, detail: string])[];
  /** Under the rows, or in their place. */
  readonly notes?: readonly string[];
}

const TITLES = { closed: "closed", takeProfit: "take profit filled", stopLoss: "stop loss filled" } as const;

export function closedWords(closed: ClosedSummary): EndingWords {
  const asset = closed.marketSymbol.replace(/-USD$/, "");
  if (closed.kind === "liquidated") {
    return {
      title: `${asset} ${closed.direction} liquidated`,
      figure: signedDollars(closed.margin.negated()),
      tone: "loss",
      lines: ["margin", "lost"],
      rows: closed.price ? [["Liquidation price", liquidationPrice(closed.price, closed.direction)]] : [],
      notes: [...(closed.whileDelayed ? ["It happened while prices were delayed."] : []), "Your other funds were not affected."],
    };
  }
  const side = closed.direction === "long" ? "Long" : "Short";
  return {
    title: closed.kind === "closed" ? `${side} ${asset} closed` : `${asset} ${TITLES[closed.kind]}`,
    figure: signedDollars(closed.result),
    tone: closed.result.isZero() ? "plain" : closed.result.isPositive() ? "gain" : "loss",
    lines: ["result", "after fees"],
    rows: [
      ...(closed.price && closed.kind !== "closed" ? [["Price", price(closed.price)] as const] : []),
      ["Back to available", dollars(closed.returned)],
      ["Margin", dollars(closed.margin)],
    ],
  };
}
