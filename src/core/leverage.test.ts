import { describe, expect, it } from "vitest";
import { exact } from "./decimal";
import { DEMO_RULES, SPEC_DEMO_MARKETS } from "./demoData";
import type { LeverageReading } from "./leverage";
import { leverageChips, leverageHaptic, leverageReadings } from "./leverage";
import type { OrderTicket } from "./ticket";

function ticket(symbol: string, direction: "long" | "short" = "long"): OrderTicket {
  const market = SPEC_DEMO_MARKETS.find((m) => m.symbol === symbol);
  if (!market) throw new Error(symbol);
  return { market, direction, kind: { type: "market" }, amountMode: "margin", leverage: 5, autoClose: {} };
}

function at(readings: readonly LeverageReading[], leverage: number): LeverageReading {
  const reading = readings[leverage - 1];
  if (!reading) throw new Error(`no ${leverage}X`);
  return reading;
}

describe("leverage readings (flows.md §3 and §7, motion.md §12)", () => {
  const sol = leverageReadings(ticket("SOL-USD"), exact("70"), DEMO_RULES);

  it("covers 1X to the market maximum", () => {
    expect(sol).toHaveLength(25);
    expect(sol[0]?.leverage).toBe(1);
  });

  it("matches the SOL ticket at 5X", () => {
    const r = at(sol, 5);
    expect([r.size, r.liquidation, r.distance, r.state, r.reason]).toEqual(["$350.00", "$150.55", "19.5%", "safe", ""]);
  });

  it("turns Caution at 19X and reads the slider value at the maximum", () => {
    expect(at(sol, 18).state).toBe("safe");
    expect(at(sol, 19).state).toBe("caution");
    expect(at(sol, 25).valueText).toBe("25X. Liquidation price $180.47, 3.5% below. Caution.");
    expect(at(sol, 25).reason).toBe("Under 5% from liquidation.");
  });

  it("turns Danger at 41X on BTC and keeps two decimals under 1%", () => {
    const btc = leverageReadings(ticket("BTC-USD"), exact("70"), DEMO_RULES);
    expect(btc).toHaveLength(80);
    expect(at(btc, 40).state).toBe("caution");
    expect(at(btc, 41).state).toBe("danger");
    expect(at(btc, 41).reason).toBe("Under 2% from liquidation.");
    expect(at(btc, 80).distance).toBe("0.75%");
  });

  it("pins the meter beyond 20% and says above for a short", () => {
    expect(at(sol, 1).meter).toBe(1);
    expect(at(sol, 5).meter).toBeCloseTo(0.975, 6);
    const short = leverageReadings(ticket("SOL-USD", "short"), exact("70"), DEMO_RULES);
    expect(at(short, 5).liquidation).toBe("$223.47");
    expect(at(short, 5).valueText).toContain("19.5% above");
  });
});

describe("leverage chips and haptics", () => {
  it("offers Min, 2X, 5X, 10X and Max", () => {
    expect(leverageChips(25).map((c) => c.label)).toEqual(["Min", "2X", "5X", "10X", "Max"]);
    expect(leverageChips(25).at(-1)?.accessibleName).toBe("Max, 25X");
    expect(leverageChips(5).map((c) => c.label)).toEqual(["Min", "2X", "Max"]);
  });

  it("names the haptic for each detent", () => {
    const sol = leverageReadings(ticket("SOL-USD"), exact("70"), DEMO_RULES);
    expect(leverageHaptic(at(sol, 5), at(sol, 6), 25)).toBe("selection");
    expect(leverageHaptic(at(sol, 18), at(sol, 19), 25)).toBe("decrease");
    expect(leverageHaptic(at(sol, 19), at(sol, 18), 25)).toBe("increase");
    expect(leverageHaptic(at(sol, 24), at(sol, 25), 25)).toBe("impactLight");
    expect(leverageHaptic(at(sol, 2), at(sol, 1), 25)).toBe("impactLight");
  });
});
