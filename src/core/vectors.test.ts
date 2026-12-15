import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import * as AmountInput from "./amountInput";
import type { AmountKey } from "./amountInput";
import type { Decimal } from "./decimal";
import { exact, rounded } from "./decimal";
import * as Format from "./format";
import * as TradingMath from "./math";
import type { OrderFlowEvent, OrderFlowState } from "./orderFlow";
import { EDITING, reduceOrderFlow } from "./orderFlow";
import { accountSummary, snapshot } from "./position";
import { DemoPriceWalk } from "./priceWalk";
import type { RiskMeasure } from "./risk";
import { BUFFER_POLICY, DISTANCE_POLICY, riskLevel } from "./risk";
import { SeededGenerator } from "./seededGenerator";
import type { OrderTicket, TicketIssue } from "./ticket";
import { evaluateTicket, orderPreview } from "./ticket";
import type { AutoClose, Direction, Market, OrderKind, Position, TradingRules } from "./types";
import vectors from "./vectors/test-vectors.json";

/**
 * Drives the TypeScript core from the vectors shared with the Swift core.
 * Expected values were computed independently of both cores from out/flows.md.
 */

type NumericCase = { name: string; expected: string; scale: number } & Record<string, unknown>;
type DisplayValue = { value: string; display: string; scale?: number };

const d = (text: unknown): Decimal => exact(String(text));
const int = (value: unknown): number => Number(value);
const direction = (value: unknown): Direction => (value === "short" ? "short" : "long");

function expectScaled(actual: Decimal, expected: string, scale: number, label: string): void {
  expect(rounded(actual, scale).toFixed(scale), label).toBe(exact(expected).toFixed(scale));
}

function eachNumeric(cases: NumericCase[], compute: (c: NumericCase) => Decimal): void {
  for (const c of cases) {
    it(c.name, () => expectScaled(compute(c), c.expected, c.scale, c.name));
  }
}

const rules: TradingRules = {
  maintenanceMarginRate: d(vectors.rules.maintenanceMarginRate),
  takerFeeRate: d(vectors.rules.takerFeeRate),
  minimumPositionSize: d(vectors.rules.minimumPositionSize),
};
const mmr = rules.maintenanceMarginRate;

function autoClose(raw: { takeProfit?: string; stopLoss?: string } | undefined): AutoClose {
  return {
    takeProfit: raw?.takeProfit === undefined ? undefined : d(raw.takeProfit),
    stopLoss: raw?.stopLoss === undefined ? undefined : d(raw.stopLoss),
  };
}

function orderKind(raw: { type: string; price?: string }): OrderKind {
  return raw.type === "limit" ? { type: "limit", price: d(raw.price ?? "0") } : { type: "market" };
}

function testMarket(symbol: string, price: string, maxLeverage = 80): Market {
  const base = symbol.split("-")[0] ?? symbol;
  return { symbol, baseAsset: base, name: base, price: d(price), change24h: d("0"), maxLeverage };
}

describe("shared vectors file", () => {
  it("matches the copy next to the native project when it is present", () => {
    const shared = fileURLToPath(new URL("../../../shared/test-vectors.json", import.meta.url));
    if (!existsSync(shared)) return;
    expect(JSON.parse(readFileSync(shared, "utf8"))).toEqual(vectors);
  });

  it("uses the documented rules", () => {
    expect(vectors.schema).toBe("perpetuals-finance/test-vectors");
    expect(vectors.version).toBe(1);
  });
});

describe("math", () => {
  const m = vectors.math;
  describe("size", () => eachNumeric(m.size, (c) => TradingMath.size(d(c.margin), int(c.leverage))));
  describe("quantity", () => eachNumeric(m.quantity, (c) => TradingMath.quantity(d(c.size), d(c.price))));
  describe("moveToLiquidation", () =>
    eachNumeric(m.moveToLiquidation, (c) => TradingMath.moveToLiquidation(int(c.leverage), mmr)));
  describe("liquidationPrice", () =>
    eachNumeric(m.liquidationPrice, (c) =>
      TradingMath.liquidationPrice(direction(c.direction), d(c.entryPrice), int(c.leverage), d(c.maintenanceMarginRate)),
    ));
  describe("unrealisedPnL", () =>
    eachNumeric(m.unrealisedPnL, (c) =>
      TradingMath.unrealisedPnL(direction(c.direction), d(c.quantity), d(c.entryPrice), d(c.markPrice)),
    ));
  describe("returnOnMargin", () => eachNumeric(m.returnOnMargin, (c) => TradingMath.returnOnMargin(d(c.pnl), d(c.margin))));
  describe("priceForReturnOnMargin", () =>
    eachNumeric(m.priceForReturnOnMargin, (c) =>
      TradingMath.priceForReturnOnMargin(d(c.target), direction(c.direction), d(c.entryPrice), int(c.leverage)),
    ));
  describe("returnOnMarginAtPrice", () =>
    eachNumeric(m.returnOnMarginAtPrice, (c) =>
      TradingMath.returnOnMarginAtPrice(d(c.price), direction(c.direction), d(c.entryPrice), int(c.leverage)),
    ));
  describe("largestLossShare", () =>
    eachNumeric(m.largestLossShare, (c) => TradingMath.largestLossShare(int(c.leverage), mmr)));
  describe("bufferLeft", () =>
    eachNumeric(m.bufferLeft, (c) => TradingMath.bufferLeft(d(c.pnl), d(c.margin), int(c.leverage), mmr)));
  describe("distanceToLiquidation", () =>
    eachNumeric(m.distanceToLiquidation, (c) => TradingMath.distanceToLiquidation(d(c.markPrice), d(c.liquidationPrice))));
  describe("fee", () => eachNumeric(m.fee, (c) => TradingMath.fee(d(c.size), d(c.rate))));
  describe("fundingPerHour", () =>
    eachNumeric(m.fundingPerHour, (c) => TradingMath.fundingPerHour(direction(c.direction), d(c.size), d(c.ratePerHour))));
  describe("realisedPnL", () =>
    eachNumeric(m.realisedPnL, (c) =>
      TradingMath.realisedPnL(direction(c.direction), d(c.margin), int(c.leverage), d(c.entryPrice), d(c.exitPrice), d(c.feeRate)),
    ));
});

describe("format", () => {
  const f = vectors.format;
  const table: Array<[string, Array<{ input: string; expected: string }>, (v: Decimal) => string]> = [
    ["dollars", f.dollars, Format.dollars],
    ["signedDollars", f.signedDollars, Format.signedDollars],
    ["price", f.price, Format.price],
    ["compactDollars", f.compactDollars, Format.compactDollars],
    ["signedPercent", f.signedPercent, Format.signedPercent],
    ["distancePercent", f.distancePercent, Format.distancePercent],
    ["fundingPercent", f.fundingPercent, Format.fundingPercent],
  ];
  for (const [name, cases, formatter] of table) {
    describe(name, () => {
      for (const c of cases) {
        it(`${c.input} reads ${c.expected}`, () => expect(formatter(d(c.input))).toBe(c.expected));
      }
    });
  }
  it("leverage", () => {
    for (const c of f.leverage) expect(Format.leverage(c.input)).toBe(c.expected);
  });
  it("quantity", () => {
    for (const c of f.quantity) expect(Format.quantity(d(c.input), c.asset)).toBe(c.expected);
  });
  it("priceScale", () => {
    for (const c of f.priceScale) expect(Format.priceScale(d(c.input))).toBe(c.expected);
  });
});

describe("risk", () => {
  const policies = { distanceToLiquidation: DISTANCE_POLICY, bufferLeft: BUFFER_POLICY } as const;

  it("default thresholds match the vectors", () => {
    for (const [measure, policy] of Object.entries(policies)) {
      const expected = vectors.risk.policies[measure as RiskMeasure];
      expect(policy.cautionAtOrBelow.equals(d(expected.cautionAtOrBelow))).toBe(true);
      expect(policy.dangerBelow.equals(d(expected.dangerBelow))).toBe(true);
    }
  });

  for (const c of vectors.risk.levels) {
    it(`${c.policy} ${c.value} is ${c.expected}`, () => {
      const policy = policies[c.policy as RiskMeasure];
      const reading = { distanceToLiquidation: d("1"), bufferLeft: d("1"), [c.policy]: d(c.value) };
      expect(riskLevel(policy, reading)).toBe(c.expected);
    });
  }

  for (const c of vectors.risk.readings) {
    it(c.name, () => {
      const reading = { distanceToLiquidation: d(c.distanceToLiquidation), bufferLeft: d(c.bufferLeft) };
      expect(riskLevel(DISTANCE_POLICY, reading)).toBe(c.expected.distanceToLiquidation);
      expect(riskLevel(BUFFER_POLICY, reading)).toBe(c.expected.bufferLeft);
    });
  }
});

function toPosition(raw: (typeof vectors.positions)[number]): Position {
  return {
    id: raw.id,
    marketSymbol: raw.marketSymbol,
    direction: direction(raw.direction),
    leverage: raw.leverage,
    margin: d(raw.margin),
    entryPrice: d(raw.entryPrice),
    autoClose: autoClose("autoClose" in raw ? raw.autoClose : undefined),
  };
}

describe("positions", () => {
  for (const raw of vectors.positions) {
    it(`${raw.id} at ${raw.markPrice}`, () => {
      const e = raw.expected;
      const s = snapshot(toPosition(raw), d(raw.markPrice), rules);
      const asset = raw.marketSymbol.split("-")[0] ?? "";
      const check = (actual: Decimal, expected: DisplayValue, label: string): void =>
        expectScaled(actual, expected.value, expected.scale ?? 8, label);

      expect(Format.dollars(s.size).replace("$", "").replace(/,/g, "")).toBe(e.size);
      check(s.quantity, e.quantity, "quantity");
      expect(Format.quantity(s.quantity, asset)).toBe(e.quantity.display);
      check(s.liquidationPrice, e.liquidationPrice, "liquidation");
      expect(Format.price(s.liquidationPrice)).toBe(e.liquidationPrice.display);
      check(s.unrealisedPnL, e.unrealisedPnL, "pnl");
      expect(Format.signedDollars(s.unrealisedPnL)).toBe(e.unrealisedPnL.display);
      check(s.returnOnMargin, e.returnOnMargin, "return");
      expect(Format.signedPercent(s.returnOnMargin)).toBe(e.returnOnMargin.display);
      check(s.risk.distanceToLiquidation, e.distanceToLiquidation, "distance");
      expect(Format.distancePercent(s.risk.distanceToLiquidation)).toBe(e.distanceToLiquidation.display);
      check(s.risk.bufferLeft, e.bufferLeft, "buffer");
      expect(Format.distancePercent(s.risk.bufferLeft)).toBe(e.bufferLeft.display);
      expect(s.isLiquidated).toBe(e.isLiquidated);
      expect(riskLevel(DISTANCE_POLICY, s.risk)).toBe(e.riskLevel.distanceToLiquidation);
      expect(riskLevel(BUFFER_POLICY, s.risk)).toBe(e.riskLevel.bufferLeft);
    });
  }
});

describe("account", () => {
  it("adds up to the demo equity", () => {
    const a = vectors.account;
    const snapshots = a.positionIds.map((id) => {
      const raw = vectors.positions.find((p) => p.id === id);
      if (!raw) throw new Error(`Missing position ${id}`);
      return snapshot(toPosition(raw), d(raw.markPrice), rules);
    });
    const summary = accountSummary(d(a.available), snapshots);
    expect(Format.dollars(summary.marginInPositions)).toBe(a.expected.marginInPositions.display);
    expect(Format.signedDollars(summary.unrealisedPnL)).toBe(a.expected.unrealisedPnL.display);
    expect(Format.dollars(summary.equity)).toBe(a.expected.equity.display);
    expect(summary.equity.equals(d(a.expected.equity.value))).toBe(true);
  });
});

describe("order preview", () => {
  for (const c of vectors.orderPreview) {
    it(c.name, () => {
      const ticket: OrderTicket = {
        market: testMarket(c.market, c.marketPrice),
        direction: direction(c.direction),
        kind: orderKind(c.kind),
        margin: d(c.margin),
        leverage: c.leverage,
        autoClose: autoClose(c.autoClose),
      };
      const p = orderPreview(ticket, d(c.margin), rules);
      const e: Record<string, DisplayValue> = c.expected;
      const asset = c.market.split("-")[0] ?? "";
      const pairs: Array<[string, Decimal | undefined, (v: Decimal) => string]> = [
        ["size", p.size, Format.dollars],
        ["quantity", p.quantity, (v) => Format.quantity(v, asset)],
        ["entryPrice", p.entryPrice, Format.price],
        ["liquidationPrice", p.liquidationPrice, Format.price],
        ["distanceToLiquidation", p.distanceToLiquidation, Format.distancePercent],
        ["fee", p.fee, Format.dollars],
        ["takeProfitResult", p.takeProfitResult, Format.signedDollars],
        ["stopLossResult", p.stopLossResult, Format.signedDollars],
      ];
      for (const [key, actual, formatter] of pairs) {
        const expected = e[key];
        if (expected === undefined) {
          expect(actual, key).toBeUndefined();
          continue;
        }
        if (actual === undefined) throw new Error(`${key} missing`);
        expectScaled(actual, expected.value, key === "size" ? 2 : 8, key);
        expect(formatter(actual), key).toBe(expected.display);
      }
    });
  }
});

function issueValue(issue: TicketIssue): string | undefined {
  switch (issue.type) {
    case "aboveAvailable":
      return issue.available.toFixed();
    case "belowMinimum":
      return issue.minimumPositionSize.toFixed();
    case "leverageOutOfRange":
      return String(issue.maximum);
    case "limitPriceMissing":
      return undefined;
    case "takeProfitWrongSide":
    case "stopLossWrongSide":
      return issue.entryPrice.toFixed();
    case "stopLossBeyondLiquidation":
      return rounded(issue.liquidationPrice, 8).toFixed();
  }
}

describe("ticket validation", () => {
  for (const c of vectors.ticketValidation) {
    it(c.name, () => {
      const ticket: OrderTicket = {
        market: testMarket(c.market, c.marketPrice, c.maxLeverage),
        direction: direction(c.direction),
        kind: orderKind(c.kind),
        margin: c.margin === null ? undefined : d(c.margin),
        leverage: c.leverage,
        autoClose: autoClose(c.autoClose),
      };
      const state = evaluateTicket(ticket, d(c.available), rules);
      expect(state.type).toBe(c.expected.state);
      const issues = state.type === "invalid" ? state.issues : [];
      expect(issues.map((i) => ({ type: i.type, value: issueValue(i) }))).toEqual(
        c.expected.issues.map((i) => ({ type: i.type, value: "value" in i ? exact(i.value).toFixed() : undefined })),
      );
    });
  }
});

describe("amount input", () => {
  const { limits } = vectors.amountInput;
  const toKey = (key: string): AmountKey =>
    key === "." ? { type: "decimalSeparator" } : key === "delete" ? { type: "delete" } : { type: "digit", digit: Number(key) };

  for (const c of vectors.amountInput.keys) {
    it(`keys: ${c.name}`, () => {
      let state = AmountInput.amountInput(limits.maxIntegerDigits, limits.maxFractionDigits);
      for (const key of c.keys) state = AmountInput.press(state, toKey(key)).state;
      expect(state.text).toBe(c.expectedText);
      expect(AmountInput.display(state)).toBe(c.expectedDisplay);
    });
  }

  for (const c of vectors.amountInput.paste) {
    it(`paste: "${c.input}"`, () => {
      const initial = AmountInput.amountInput(limits.maxIntegerDigits, limits.maxFractionDigits);
      const result = AmountInput.paste(initial, c.input);
      expect(result.accepted).toBe(c.expectedText !== null);
      expect(result.state.text).toBe(c.expectedText ?? "");
    });
  }
});

describe("order flow", () => {
  const market = testMarket("SOL-USD", "187.01", 25);
  const previewAt = (kind: OrderKind, marketPrice: string) =>
    orderPreview(
      { market: { ...market, price: d(marketPrice) }, direction: "long", kind, margin: d("70"), leverage: 5, autoClose: {} },
      d("70"),
      rules,
    );

  for (const c of vectors.orderFlow) {
    it(c.name, () => {
      const kind: OrderKind = c.kind === "limit" ? { type: "limit", price: d("180.00") } : { type: "market" };
      let state: OrderFlowState = EDITING;
      for (const raw of c.events) {
        const [name = "", argument] = raw.split(":");
        const event: OrderFlowEvent =
          name === "review"
            ? { type: "review", preview: previewAt(kind, "187.01") }
            : name === "priceUpdated"
              ? { type: "priceUpdated", preview: previewAt(kind, argument ?? "187.01") }
              : ({ type: name } as OrderFlowEvent);
        state = reduceOrderFlow(state, event);
      }
      const label = state.type === "completed" ? `completed.${state.outcome.type}` : state.type;
      expect(label).toBe(c.expected);
      if ("expectedEntryPrice" in c && state.type === "reviewing") {
        expect(state.preview.entryPrice.equals(d(c.expectedEntryPrice))).toBe(true);
      }
    });
  }
});

describe("feed", () => {
  it("SplitMix64 matches the reference sequence", () => {
    const generator = new SeededGenerator(BigInt(vectors.feed.splitMix64.seed));
    const values = vectors.feed.splitMix64.first.map(() => generator.next().toString());
    expect(values).toEqual(vectors.feed.splitMix64.first);
  });

  it("the demo price walk replays the same session", () => {
    const walk = vectors.feed.priceWalk;
    const markets = walk.markets.map((m) => ({ symbol: m.symbol, price: d(m.price) }));
    const demo = new DemoPriceWalk(markets, BigInt(walk.seed), walk.maxStepBasisPoints);
    for (const expected of walk.steps) {
      const ticks = demo.next();
      expect(ticks.map((t) => ({ symbol: t.symbol, price: t.price.toFixed(), sequence: t.sequence }))).toEqual(
        expected.map((t) => ({ ...t, price: exact(t.price).toFixed() })),
      );
    }
  });
});
