import { describe, expect, it } from "vitest";
import { exact, whole } from "./decimal";
import { liquidation, moveToLiquidation } from "./liquidationModel";
import { DEMO_RULES } from "./demoData";
import type { MarginTier, TradingRules } from "./types";
import { maintenanceMargin, maintenanceRate, pricedTiers, tierAt, venueLiquidation } from "./venueMargin";

const tier = (lowerBound: string, maxLeverage: number): MarginTier => ({ lowerBound: exact(lowerBound), maxLeverage });
const fixed = (value: { toFixed: (n: number) => string }, places = 8): string => value.toFixed(places);

describe("venue maintenance rule", () => {
  it("is half the initial margin at the tier's maximum leverage", () => {
    expect(fixed(maintenanceRate(50))).toBe("0.01000000");
    expect(fixed(maintenanceRate(25))).toBe("0.02000000");
    expect(fixed(maintenanceRate(20))).toBe("0.02500000");
    expect(() => maintenanceRate(0)).toThrow();
  });

  it("adds a deduction per tier so the maintenance margin is continuous", () => {
    // Illustrative table with the shape of the venue's: 40X up to 150M, 20X above.
    const tiers = pricedTiers([tier("150000000", 20), tier("0", 40)]);
    expect(tiers.map((t) => t.maxLeverage)).toEqual([40, 20]);
    expect(fixed(tiers[1]?.deduction ?? whole(0), 2)).toBe("1875000.00");
    const below = maintenanceMargin(tiers, exact("149999999.99"));
    const at = maintenanceMargin(tiers, exact("150000000"));
    expect(fixed(at, 2)).toBe("1875000.00");
    expect(at.minus(below).abs().lessThan(exact("0.01"))).toBe(true);
    expect(tierAt(tiers, exact("150000000")).maxLeverage).toBe(20);
  });

  it("refuses a table that does not start at zero", () => {
    expect(() => pricedTiers([tier("10", 20)])).toThrow();
    expect(() => pricedTiers([])).toThrow();
  });
});

describe("venue isolated liquidation", () => {
  const base = pricedTiers([tier("0", 25)]);

  it("charges maintenance on the notional at the liquidation price", () => {
    // SOL $70 at 5X from $187.01 with l = 2%: long 187.01 × 0.8 ÷ 0.98, short 187.01 × 1.2 ÷ 1.02.
    const long = venueLiquidation("long", exact("187.01"), exact("70"), exact("350"), base);
    const short = venueLiquidation("short", exact("187.01"), exact("70"), exact("350"), base);
    expect(fixed(long.price, 6)).toBe("152.661224");
    expect(fixed(short.price, 6)).toBe("220.011765");
    // At the line, equity equals the maintenance margin.
    const quantity = exact("350").dividedBy(exact("187.01"));
    const equity = exact("70").plus(quantity.times(long.price.minus(exact("187.01"))));
    expect(fixed(equity, 10)).toBe(fixed(long.maintenanceMargin, 10));
  });

  it("finds the tier at the liquidation price and stays continuous across a boundary", () => {
    const tiers = pricedTiers([tier("0", 10), tier("1000", 5)]);
    // Size $2,000 at 2X from $100: the notional at the line is above $1,000, so the 5X tier applies.
    const result = venueLiquidation("long", exact("100"), exact("1000"), exact("2000"), tiers);
    expect(result.tier.maxLeverage).toBe(5);
    const quantity = exact("20");
    const equity = exact("1000").plus(quantity.times(result.price.minus(exact("100"))));
    expect(fixed(equity, 10)).toBe(fixed(maintenanceMargin(tiers, quantity.times(result.price)), 10));
  });

  it("has no liquidation price above zero for a long at 1X", () => {
    expect(venueLiquidation("long", exact("187.01"), exact("350"), exact("350"), base).price.isZero()).toBe(true);
  });
});

describe("liquidation model in the rules", () => {
  const live: TradingRules = { ...DEMO_RULES, feeRate: exact("0.00045"), liquidation: { kind: "venueIsolated", tiers: [tier("0", 25)] } };

  it("keeps the demo rule when no model is set", () => {
    expect(fixed(liquidation(DEMO_RULES, "long", exact("187.01"), exact("70"), exact("350")).price, 5)).toBe("150.54305");
    expect(fixed(moveToLiquidation(DEMO_RULES, 5), 4)).toBe("0.1950");
  });

  it("uses the venue rule in live rules, and the smaller of the long and short moves for a new ticket", () => {
    expect(fixed(liquidation(live, "long", exact("187.01"), exact("70"), exact("350")).price, 6)).toBe("152.661224");
    // (1/5 − 0.02) ÷ 1.02
    expect(fixed(moveToLiquidation(live, 5), 6)).toBe("0.176471");
  });
});
