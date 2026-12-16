import { describe, expect, it } from "vitest";
import * as AmountInput from "./amountInput";
import { exact } from "./decimal";
import { demoAccountSummary, demoSnapshots, DEMO_MARKETS } from "./demoData";
import * as Format from "./format";
import { DemoPriceWalk } from "./priceWalk";
import { RISK_RULE, assessRisk, sortedByRisk } from "./risk";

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

  it("orders positions riskiest first: state, then distance", () => {
    expect(sortedByRisk(demoSnapshots()).map((s) => s.position.id)).toEqual([
      "demo-doge-long",
      "demo-eth-short",
      "demo-sol-long",
    ]);
  });
});

describe("risk rule", () => {
  it("accepts other thresholds", () => {
    const wider = { ...RISK_RULE, distanceCautionBelow: exact("0.10") };
    const reading = { distanceToLiquidation: exact("0.08"), bufferLeft: exact("1") };
    expect(assessRisk(reading).state).toBe("safe");
    expect(assessRisk(reading, wider).state).toBe("caution");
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
