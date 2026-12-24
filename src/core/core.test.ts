import { describe, expect, it } from "vitest";
import * as AmountInput from "./amountInput";
import { exact, rounded } from "./decimal";
import { demoAccountSummary, demoSnapshots, DEMO_MARKETS } from "./demoData";
import * as Format from "./format";
import { DemoPriceWalk } from "./priceWalk";
import { NO_WARNING, dayMoveLabel, meterStateLabel, readingSentence, stateRowWord } from "./copy";
import { RISK_RULE, assessRisk, sortedByRisk } from "./risk";
import type { RiskAssessment } from "./risk";

describe("demo data", () => {
  it("agrees with the demo dataset", () => {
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

describe("band and unit chosen after rounding", () => {
  it("gives a price that rounds into the band above that band's decimals", () => {
    expect(Format.price(exact("0.99999"))).toBe("$1.00");
    expect(Format.price(exact("0.999949"))).toBe("$0.9999");
    expect(Format.price(exact("0.0999996"))).toBe("$0.1000");
    expect(Format.priceScale(exact("-0.99999"))).toBe(2);
  });

  it("moves a compact amount that rounds to 1000 of a unit to the next unit", () => {
    expect(Format.compactDollars(exact("999999"))).toBe("$1.00M");
    expect(Format.compactDollars(exact("999994"))).toBe("$999.99K");
    expect(Format.compactDollars(exact("999995000"))).toBe("$1.00B");
    expect(Format.compactDollars(exact("999999999999"))).toBe("$1.00T");
  });

  it("switches to K from $1,000 after rounding and keeps the sign of a negative amount", () => {
    expect(Format.compactDollars(exact("999.995"))).toBe("$1.00K");
    expect(Format.compactDollars(exact("999.994"))).toBe("$999.99");
    expect(Format.compactDollars(exact("-999999"))).toBe("−$1.00M");
  });

  it("takes the liquidation price band from the rounding toward the mark", () => {
    expect(Format.liquidationPrice(exact("0.99994"), "long")).toBe("$1.00");
    expect(Format.liquidationPrice(exact("0.99994"), "short")).toBe("$0.9999");
    expect(Format.liquidationPrice(exact("0.0999991"), "long")).toBe("$0.1000");
  });
});

describe("price walk", () => {
  it("keeps every price positive and equal to the price shown", () => {
    const walk = new DemoPriceWalk(DEMO_MARKETS, 3n);
    for (let step = 0; step < 400; step += 1) {
      for (const tick of walk.next()) {
        expect(tick.price.greaterThan(0)).toBe(true);
        expect(tick.price.equals(rounded(tick.price, Format.priceScale(tick.price)))).toBe(true);
      }
    }
  });

  it("rounds each new price at the decimals of that new price", () => {
    const markets = [
      { symbol: "UNIT-USD", price: exact("1.00") },
      { symbol: "TENTH-USD", price: exact("0.1000") },
    ];
    const walk = new DemoPriceWalk(markets, 4n);
    const steps = Array.from({ length: 4 }, () => walk.next().map((t) => Format.price(t.price)));
    expect(steps).toEqual([
      ["$1.00", "$0.099910"],
      ["$1.00", "$0.099890"],
      ["$0.9992", "$0.1000"],
      ["$1.00", "$0.1001"],
    ]);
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

  it("reads a comma as a decimal point until a third digit follows it", () => {
    const typed = (text: string) => {
      let state = AmountInput.amountInput();
      for (const c of text) {
        state = AmountInput.press(state, c === "<" ? { type: "delete" } : c === "," ? { type: "decimalSeparator", comma: true } : c === "." ? { type: "decimalSeparator" } : { type: "digit", digit: Number(c) }).state;
      }
      return state.text;
    };
    expect(["1,5", "1,50", "1,000", "1,000,000", "1,000.25", "12,345,6"].map(typed)).toEqual(["1.5", "1.50", "1000", "1000000", "1000.25", "12345.6"]);
    // A point is always a point, a group never starts with zero, and seven whole digits is still the most.
    expect(["1.000", "0,950", "12345,678", "1,00<<<500"].map(typed)).toEqual(["1.00", "0.95", "12345.67", "1500"]);
  });

  it("refuses digits outside 0 to 9", () => {
    const result = AmountInput.press(AmountInput.amountInput(), { type: "digit", digit: 12 });
    expect(result.accepted).toBe(false);
  });
});

describe("no state is called safe", () => {
  const calm: RiskAssessment = { state: "safe", reason: undefined, byBuffer: "safe", byDistance: "safe" };
  const caution: RiskAssessment = { state: "caution", reason: "distanceUnder5", byBuffer: "safe", byDistance: "caution" };

  it("reads the day's move with its direction, to two decimals", () => {
    expect(dayMoveLabel("SOL", exact("-0.048"))).toBe("SOL down 4.80% in 24h");
    expect(dayMoveLabel("BTC", exact("0.0018"))).toBe("BTC up 0.18% in 24h");
    expect(dayMoveLabel("ETH", exact("0"))).toBe("ETH flat in 24h");
    expect(dayMoveLabel("DOGE", undefined)).toBeUndefined();
  });

  it("puts the day's move under the meter only while no warning applies", () => {
    expect(meterStateLabel(calm, "SOL down 4.80% in 24h")).toBe("SOL down 4.80% in 24h");
    expect(meterStateLabel(calm)).toBeUndefined();
    expect(meterStateLabel(caution, "SOL down 4.80% in 24h")).toBe("Caution · under 5%");
  });

  it("says No warning in a row and aloud", () => {
    expect(stateRowWord(calm)).toBe(NO_WARNING);
    expect(readingSentence(exact("0.195"), exact("150.55"), "long", calm)).toBe("19.5% to liquidation. Liquidation price $150.55. No warning.");
  });
});
