import { describe, expect, it } from "vitest";
import { dragRange, dragTo, nextStep, priceAtStep, restStep, topStep } from "./autoCloseDrag";
import type { AutoCloseSide } from "./autoCloseDrag";
import type { AutoCloseBasis } from "./autoCloseForm";
import { returnForPrice } from "./autoCloseForm";
import { exact, whole } from "./decimal";
import { price, priceScale } from "./format";
import { savedMarkets } from "./live/savedSnapshot";
import { seededPositions } from "./seed";
import { snapshot } from "./position";
import { checkAutoClose } from "./ticket";
import type { Direction, Position } from "./types";

const markets = new Map(savedMarkets().map((m) => [m.symbol, m]));
const seeded = seededPositions((symbol) => markets.get(symbol)) ?? [];
function basisOf(position: Position, mark?: string): AutoCloseBasis {
  const market = markets.get(position.marketSymbol);
  if (!market) throw new Error(position.marketSymbol);
  const s = snapshot(position, mark ? exact(mark) : market.price, market.rules);
  return {
    direction: position.direction,
    referencePrice: s.markPrice,
    leverage: position.leverage,
    liquidationPrice: s.liquidationPrice,
    size: position.size,
    entryPrice: position.entryPrice,
    margin: position.margin,
  };
}
const [sol, eth, doge] = seeded;
if (!sol || !eth || !doge) throw new Error("the example positions");
const opened = (symbol: string, direction: Direction, leverage: number, entry = markets.get(symbol)?.price ?? exact("1")): Position => ({
  id: "x",
  marketSymbol: symbol,
  direction,
  leverage,
  margin: whole(70),
  size: whole(70 * leverage),
  entryPrice: entry,
  autoClose: {},
});
const range = (side: AutoCloseSide, basis: AutoCloseBasis) => {
  const found = dragRange(side, basis);
  if (!found) throw new Error("no step fits");
  return found;
};

describe("where a line may rest", () => {
  it("SOL long, winning: the take profit past the price, the stop from liquidation up to the price, past the entry", () => {
    const basis = basisOf(sol);
    // +12.6% now, liquidation at −89.8%.
    expect(range("takeProfit", basis)).toEqual({ low: 3, high: 20 });
    expect(range("stopLoss", basis)).toEqual({ low: -17, high: 2 });
    expect(priceAtStep(2, basis).greaterThan(sol.entryPrice)).toBe(true);
  });

  it("ETH short: the same, the other way up", () => {
    const basis = basisOf(eth);
    expect(range("takeProfit", basis)).toEqual({ low: 3, high: 20 });
    expect(range("stopLoss", basis)).toEqual({ low: -15, high: 2 });
    expect(priceAtStep(3, basis).lessThan(basis.referencePrice)).toBe(true);
    expect(priceAtStep(-15, basis).lessThan(basis.liquidationPrice)).toBe(true);
    expect(priceAtStep(-16, basis).lessThan(basis.liquidationPrice)).toBe(false);
  });

  it("DOGE, six decimals: losing now, and every step is a price of its own", () => {
    const basis = basisOf(doge);
    expect(range("stopLoss", basis)).toEqual({ low: -10, high: -2 });
    const prices = Array.from({ length: 31 }, (_, i) => price(priceAtStep(i - 10, basis)));
    expect(prices[0]).toBe("$0.045483");
    expect(new Set(prices).size).toBe(31);
  });

  it("a position in Danger: what is left between the price and liquidation, and nothing once no step fits", () => {
    const danger = basisOf(doge, "0.0461");
    expect(range("stopLoss", danger)).toEqual({ low: -10, high: -8 });
    expect(range("takeProfit", danger)).toEqual({ low: -7, high: 20 });
    expect(dragRange("stopLoss", basisOf(doge, "0.04540"))).toBeUndefined();
    const btc = basisOf(opened("BTC-USD", "long", 40));
    expect(range("stopLoss", btc)).toEqual({ low: -10, high: -1 });
  });

  it("a gain past +100% still has a take profit to set, on a scale that moves in jumps", () => {
    expect(topStep(basisOf(sol))).toBe(20);
    const far = basisOf(sol, "72.00");
    // +143.8%: the top is the next quarter past +193.8%.
    expect(topStep(far)).toBe(40);
    expect(topStep(basisOf(sol, "72.20"))).toBe(40);
    expect(range("takeProfit", far)).toEqual({ low: 29, high: 40 });
    expect(range("stopLoss", far).high).toBe(28);
  });

  it("a short at 1X never asks for a price at or under zero", () => {
    const basis = basisOf(opened("SOL-USD", "short", 1));
    const { high } = range("takeProfit", basis);
    expect(high).toBe(19);
    expect(priceAtStep(high, basis).greaterThan(0)).toBe(true);
  });

  it("agrees with the rules for a typed price on every market, side, leverage and move", () => {
    for (const market of markets.values()) {
      for (const direction of ["long", "short"] as const) {
        for (const leverage of [1, 3, market.maxLeverage]) {
          const position = opened(market.symbol, direction, leverage);
          for (const move of ["0.995", "1", "1.004"]) {
            const basis = basisOf(position, market.price.times(move).toString());
            for (const side of ["takeProfit", "stopLoss"] as const) {
              const found = dragRange(side, basis);
              if (!found) continue;
              for (let step = found.low; step <= found.high; step += 1) {
                const at = priceAtStep(step, basis);
                expect(checkAutoClose({ ...basis, autoClose: { [side]: at } }).issues, `${market.symbol} ${direction} ${leverage}X ${side} ${step}`).toEqual([]);
                // The price is one that can be shown whole.
                expect(at.decimalPlaces()).toBeLessThanOrEqual(priceScale(at));
              }
            }
          }
        }
      }
    }
  });
});

describe("the finger", () => {
  const basis = basisOf(sol);
  const stop = range("stopLoss", basis);

  it("rests on the nearest step", () => {
    expect(dragTo("stopLoss", -0.274, basis, stop)).toEqual({ step: -5, against: undefined, reason: undefined });
    expect(dragTo("stopLoss", -0.276, basis, stop).step).toBe(-6);
  });

  it("is stopped by the current price and by liquidation, says why, and says the same however far it goes", () => {
    const up = dragTo("stopLoss", 0.2, basis, stop);
    expect(up).toEqual({ step: 2, against: "current", reason: "A stop loss on a long must be below the current price, $57.33. At $57.60 it would close at once." });
    expect(dragTo("stopLoss", 3, basis, stop)).toEqual(up);
    expect(dragTo("stopLoss", -2, basis, stop)).toEqual({
      step: -17,
      against: "liquidation",
      reason: "This position is liquidated at $45.89, before this stop loss. Set it above $45.89.",
    });
    const take = range("takeProfit", basis);
    expect(dragTo("takeProfit", 0, basis, take)).toEqual({ step: 3, against: "current", reason: "A take profit on a long must be above the current price, $57.33." });
    // The top of the scale is no rule: a higher one is typed.
    expect(dragTo("takeProfit", 4, basis, take)).toEqual({ step: 20, against: undefined, reason: undefined });
  });

  it("says it for a short", () => {
    const short = basisOf(eth);
    expect(dragTo("stopLoss", -2, short, range("stopLoss", short)).reason).toBe("This position is liquidated at $1,609.03, before this stop loss. Set it below $1,609.03.");
    expect(dragTo("takeProfit", 0, short, range("takeProfit", short)).reason).toBe("A take profit on a short must be below the current price, $1,471.70.");
  });

  it("shows the figures of the rounded price, not of the step", () => {
    const at = priceAtStep(15, basis);
    expect(price(at)).toBe("$64.31");
    expect(returnForPrice(at, basis).times(100).toFixed(2)).toBe("75.02");
  });

  it("leaves an unset line on its own side, clear of the price", () => {
    expect(restStep("takeProfit", range("takeProfit", basis))).toBe(5);
    expect(restStep("stopLoss", stop)).toBe(-2);
    expect(restStep("stopLoss", { low: -10, high: -8 })).toBe(-10);
    expect(restStep("takeProfit", { low: -7, high: 20 })).toBe(2);
  });
});

describe("a key", () => {
  it("goes to the next step from wherever the line is", () => {
    const basis = basisOf(sol);
    const stop = range("stopLoss", basis);
    expect(nextStep(exact("50.00"), 1, basis, stop)).toBe(-10);
    expect(nextStep(exact("50.00"), -1, basis, stop)).toBe(-11);
    for (let step = stop.low; step < stop.high; step += 1) {
      expect(nextStep(priceAtStep(step, basis), 1, basis, stop)).toBe(step + 1);
      expect(nextStep(priceAtStep(step + 1, basis), -1, basis, stop)).toBe(step);
    }
  });

  it("always moves the price, where several steps round to one cent", () => {
    // XRP near $1 at 20X: 5% on the margin is a quarter of a cent.
    const position = opened("XRP-USD", "long", 20, exact("1.05"));
    const basis = basisOf(position, "1.05");
    const take = range("takeProfit", basis);
    let at = priceAtStep(take.low, basis);
    const seen = [price(at)];
    for (let i = 0; i < 40; i += 1) {
      const step = Math.min(take.high, nextStep(at, 1, basis, take));
      const next = priceAtStep(step, basis);
      if (next.equals(at)) break;
      at = next;
      seen.push(price(at));
    }
    expect(seen).toEqual(["$1.06", "$1.07", "$1.08", "$1.09", "$1.10"]);
  });
});
