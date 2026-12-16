import { describe, expect, it } from "vitest";
import * as AmountInput from "./amountInput";
import { exact } from "./decimal";
import { demoAccountSummary, demoSnapshots, DEMO_MARKETS } from "./demoData";
import * as Format from "./format";
import { DemoPriceWalk } from "./priceWalk";
import { BUFFER_POLICY, DISTANCE_POLICY, riskLevel, riskPolicy, sortedByRisk } from "./risk";

describe("demo data", () => {
  it("agrees with the demo dataset in flows.md", () => {
    const rows = demoSnapshots().map((s) => [
      s.position.marketSymbol,
      Format.signedDollars(s.unrealisedPnL),
      Format.liquidationPrice(s.liquidationPrice, s.position.direction),
      Format.riskPercent(s.risk.distanceToLiquidation),
    ]);
    expect(rows).toEqual([
      ["SOL-USD", "+$8.85", "$146.84", "21.4%"],
      ["ETH-USD", "+$20.45", "$4,207.53", "11.0%"],
      ["DOGE-USD", "−$107.69", "$0.2118", "4.3%"],
    ]);
    expect(Format.dollars(demoAccountSummary().equity)).toBe("$2,291.75");
  });

  it("orders positions by the injected risk measure", () => {
    const byDistance = sortedByRisk(demoSnapshots(), DISTANCE_POLICY).map((s) => s.position.id);
    const byBuffer = sortedByRisk(demoSnapshots(), BUFFER_POLICY).map((s) => s.position.id);
    expect(byDistance).toEqual(["demo-doge-long", "demo-eth-short", "demo-sol-long"]);
    expect(byBuffer[0]).toBe("demo-doge-long");
  });
});

describe("risk policy", () => {
  it("refuses a danger threshold above the caution threshold", () => {
    expect(() => riskPolicy("bufferLeft", exact("0.2"), exact("0.5"))).toThrow();
  });

  it("accepts custom thresholds", () => {
    const policy = riskPolicy("distanceToLiquidation", exact("0.2"), exact("0.05"));
    const reading = (distance: string) => ({ distanceToLiquidation: exact(distance), bufferLeft: exact("1") });
    expect(riskLevel(policy, reading("0.15"))).toBe("caution");
    expect(riskLevel(policy, reading("0.04"))).toBe("danger");
  });
});

describe("price walk", () => {
  it("keeps every price positive and at its display scale", () => {
    const walk = new DemoPriceWalk(DEMO_MARKETS, 3n);
    for (let step = 0; step < 400; step += 1) {
      for (const tick of walk.next()) {
        expect(tick.price.greaterThan(0)).toBe(true);
        expect(tick.price.decimalPlaces()).toBeLessThanOrEqual(6);
      }
    }
  });

  it("differs between seeds", () => {
    const a = new DemoPriceWalk(DEMO_MARKETS, 7n).next().map((t) => t.price.toFixed());
    const b = new DemoPriceWalk(DEMO_MARKETS, 8n).next().map((t) => t.price.toFixed());
    expect(a).not.toEqual(b);
  });
});

describe("amount input", () => {
  it("reads the typed value", () => {
    let state = AmountInput.amountInput();
    for (const digit of [7, 0]) state = AmountInput.press(state, { type: "digit", digit }).state;
    state = AmountInput.press(state, { type: "decimalSeparator" }).state;
    expect(AmountInput.value(state)?.toFixed()).toBe("70");
    expect(AmountInput.isEmpty(AmountInput.amountInput())).toBe(true);
    expect(AmountInput.value(AmountInput.amountInput())).toBeUndefined();
  });

  it("refuses digits outside 0 to 9", () => {
    const result = AmountInput.press(AmountInput.amountInput(), { type: "digit", digit: 12 });
    expect(result.accepted).toBe(false);
  });
});
