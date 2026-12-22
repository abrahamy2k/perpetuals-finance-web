import { Decimal, ONE, ZERO, settled } from "./decimal";
import { liquidationPrice, riskPercent } from "./format";
import type { Direction } from "./types";

/**
 * The position chart's quiet references: a domain that includes the entry and, within 10%
 * of the mark, the liquidation price; 3 to 5 gridlines at nice prices; and, when liquidation is further,
 * an edge label instead of a crushed scale.
 */
export interface ChartScale {
  readonly low: Decimal;
  readonly high: Decimal;
  readonly gridlines: readonly Decimal[];
  readonly liquidationInside: boolean;
  /** "Liquidation $146.84 · 21.4% below", when liquidation stays off the plot. */
  readonly edgeLabel: string | undefined;
}

const NEAR = new Decimal("0.1");
const PAD = new Decimal("0.08");
const LABEL_ROOM = new Decimal("0.2");
const MULTIPLES = [new Decimal(5), new Decimal("2.5"), new Decimal(2), ONE];

/** The largest step of 1, 2, 2.5 or 5 × 10ⁿ that puts 3 to 5 lines inside the domain. */
export function niceGridlines(low: Decimal, high: Decimal): Decimal[] {
  for (let k = 6; k >= -8; k -= 1) {
    for (const m of MULTIPLES) {
      const step = m.times(new Decimal(10).pow(k));
      const ticks: Decimal[] = [];
      for (let x = low.dividedBy(step).ceil().times(step); x.lessThanOrEqualTo(high); x = x.plus(step)) {
        ticks.push(x);
        if (ticks.length > 5) break;
      }
      if (ticks.length >= 3 && ticks.length <= 5) return ticks;
    }
  }
  return [];
}

export function chartScale(dataLow: Decimal, dataHigh: Decimal, entry: Decimal, liquidation: Decimal, mark: Decimal, direction: Direction): ChartScale {
  const distance = mark.isZero() ? ZERO : settled(mark.minus(liquidation).abs().dividedBy(mark));
  const domain = (withLiquidation: boolean): [Decimal, Decimal] => {
    let bottom = Decimal.min(dataLow, entry);
    let top = Decimal.max(dataHigh, entry);
    if (withLiquidation) {
      bottom = Decimal.min(bottom, liquidation);
      top = Decimal.max(top, liquidation);
    }
    const pad = top.minus(bottom).times(PAD);
    return [bottom.minus(pad), top.plus(pad)];
  };
  let inside = distance.lessThanOrEqualTo(NEAR);
  let [low, high] = domain(inside);
  // Entry closer to a plotted liquidation than one label plus 8 pt (a fifth of the plot): liquidation goes to the edge label.
  if (inside && entry.minus(liquidation).abs().lessThan(high.minus(low).times(LABEL_ROOM))) {
    inside = false;
    [low, high] = domain(false);
  }
  if (!inside) {
    // The edge label reserves a quarter of the span on its side.
    const band = high.minus(low).dividedBy(4);
    if (direction === "long") low = low.minus(band);
    else high = high.plus(band);
  }
  return {
    low,
    high,
    gridlines: niceGridlines(low, high),
    liquidationInside: inside,
    edgeLabel: inside ? undefined : `Liquidation ${liquidationPrice(liquidation, direction)} · ${riskPercent(distance)} ${direction === "long" ? "below" : "above"}`,
  };
}
