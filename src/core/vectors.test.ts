import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import type { Decimal } from "./decimal";
import { exact, rounded } from "./decimal";
import { topMovers } from "./topMovers";
import * as AmountInput from "./amountInput";
import type { AmountKey } from "./amountInput";
import * as Format from "./format";
import { dollars, signedDollars } from "./format";
import type { Separators } from "./format";
import * as TradingMath from "./math";
import { accountSummary, addMargin, addMarginChipOrder, addMarginChips, canClose, closeEstimate, snapshot } from "./position";
import { SEEDED_LEDGER_HOURS, SEEDED_OPEN_HOURS, activityFor, newestFirst, relativeTime, seededHistory, seededOpenedAt } from "./history";
import type { AutoCloseSide } from "./autoCloseDrag";
import { NO_STOP_FITS, RETURN_STEP, dragRange, dragTo, priceAtStep, restStep, topStep } from "./autoCloseDrag";
import type { AutoCloseBasis } from "./autoCloseForm";
import { exactPriceForReturn, priceForReturn, resultAt, returnForPrice } from "./autoCloseForm";
import { CLEAR_RULE, addMarginPreviewCopy, availableNote, closeButton, confirmationBanner, distanceLine, limitFeeUnpaidText, limitFilledText, limitPassedText, marginAddedResult, rowStateLabel, secondPositionNotice, stateLabel } from "./copy";
import type { ConfirmationKind } from "./copy";
import type { AddMarginIssue } from "./position";
import type { OrderFlowEvent, OrderFlowState } from "./orderFlow";
import { EDITING, nothingCharged, reduceOrderFlow } from "./orderFlow";
import { DemoPriceWalk } from "./priceWalk";
import type { RiskState } from "./risk";
import { RISK_RULE, assessRisk, meterPosition, nextRiskState, riskTransition } from "./risk";
import { SeededGenerator } from "./seededGenerator";
import type { OrderTicket, TicketIssue } from "./ticket";
import { checkPositionAutoClose, evaluateTicket, limitStart, orderPreview, rememberedLeverage } from "./ticket";
import type { AutoClose, Direction, MarginTier, Market, OrderKind, Position, TradingRules } from "./types";
import { liquidationDuringGap } from "./staleGap";
import { liquidation } from "./liquidationModel";
import type { Freshness } from "./live/stale";
import { STALE_AFTER_MS, age, connectionLost, fresh, isStale, markArrived } from "./live/stale";
import { LIVE_FEE_RATE, gainersAndLosers, listedMarkets, liveRules, rememberedLeverageUnder } from "./live/markets";
import type { LiveMarket } from "./live/markets";
import { savedMarkets } from "./live/savedSnapshot";
import { parseMetaAndAssetCtxs } from "./live/venue";
import * as Seed from "./seed";
import { reconnectDelay } from "./live/backoff";
import { high24h } from "./live/candles";
import { maintenanceMargin, maintenanceRate, pricedTiers, venueLiquidation } from "./venueMargin";
import type { PendingRequest } from "./pending";
import { duplicateCheck, duplicateNotice, duplicateSendNotice, heldWhileChecking, holdPending, markStillChecking, pendingBanner, pendingLines, resolutionReport, resolvePending, resolveByLookups, resolvedRow } from "./pending";
import type { AwayEvent } from "./home";
import { awayBanner, awayEventFrom, awayHomeLine, homeActions, homeCaption, homeDelayed, homeRiskAction, homeRiskText, homeSlot } from "./home";
import { switchSide, openCount } from "./ticketSide";
import { METER_STEP_MS, METER_STYLE, METER_SURFACES } from "./meterStyle";
import { shortAddress } from "./send";
import type { CashRow } from "./ledger";
import { closeCash, closedRow, limitCancelledRow, limitFilledRow, limitPlacedRow, openCash, openedRow, rewardRow } from "./ledger";
import { REWARDS, rewardCards, rewardFor } from "./rewards";
import { chartScale } from "./chartScale";
import { contextReading } from "./contextPanel";
import vectors from "./vectors/test-vectors.json";
import type { DemoAccount } from "./account";
import { addMarginTo, applyMarks, cancelLimit, closePosition, credit, debit, openPosition, placeLimit, reservedForOrders } from "./account";

/**
 * Drives the TypeScript core from the vectors shared with the Swift core.
 * The vectors are generated from the product spec with the functions of the script
 * that verifies every figure in it, so they cannot drift from the spec unnoticed.
 */

const d = (text: unknown): Decimal => exact(String(text));
const direction = (value: unknown): Direction => (value === "short" ? "short" : "long");
const separators = (name: string): Separators => vectors.separators[name as keyof typeof vectors.separators];
const state = (value: string | null): RiskState | undefined =>
  value === "safe" || value === "caution" || value === "danger" ? value : undefined;

/** Rounds the exact result to the vector's scale and compares the decimal text. */
function expectScaled(actual: Decimal, expected: string, scale: number, label: string): void {
  expect(rounded(actual, scale).toFixed(scale), label).toBe(exact(expected).toFixed(scale));
}

const rules: TradingRules = {
  maintenanceMarginRate: d(vectors.rules.maintenanceMarginRate),
  feeRate: d(vectors.rules.feeRate),
  minimumMargin: d(vectors.rules.minimumMargin),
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

const at8 = (value: Decimal | string): string => rounded(typeof value === "string" ? d(value) : value, 8).toFixed(8);

function definedPosition(id: string, override: { margin?: string } = {}): Position {
  const raw = vectors.positionDefinitions.find((p) => p.id === id);
  if (!raw) throw new Error(`No position ${id}`);
  return {
    id: raw.id,
    marketSymbol: raw.marketSymbol,
    direction: direction(raw.direction),
    leverage: raw.leverage,
    margin: d(override.margin ?? raw.margin),
    size: d(raw.size),
    entryPrice: d(raw.entryPrice),
    autoClose: {
      takeProfit: "takeProfit" in raw.autoClose ? d(raw.autoClose.takeProfit) : undefined,
      stopLoss: "stopLoss" in raw.autoClose ? d(raw.autoClose.stopLoss) : undefined,
    },
  };
}

/** Ids of the vectors that have a test. Every test name starts with its vector id. */
const exercised = new Set<string>();
beforeEach(({ task }) => {
  exercised.add(task.name.split(/[: ]/)[0] ?? "");
});

function vectorIds(node: unknown, found: string[] = []): string[] {
  if (Array.isArray(node)) {
    for (const item of node) vectorIds(item, found);
  } else if (node !== null && typeof node === "object") {
    const id = (node as { id?: unknown }).id;
    if (typeof id === "string" && id.includes(".")) found.push(id);
    for (const value of Object.values(node)) vectorIds(value, found);
  }
  return found;
}

describe("shared vectors file", () => {
  it("matches the copy next to the native project when it is present", () => {
    const shared = fileURLToPath(new URL("../../../shared/test-vectors.json", import.meta.url));
    if (!existsSync(shared)) return;
    expect(JSON.parse(readFileSync(shared, "utf8"))).toEqual(vectors);
  });

  it("is version 2", () => {
    expect(vectors.schema).toBe("perpetuals-finance/test-vectors");
    expect(vectors.version).toBe(2);
  });
});

describe("format", () => {
  const f = vectors.format;
  const plain: Array<[string, Array<{ id: string; input: string; expected: string }>, (v: Decimal) => string]> = [
    ["dollars", f.dollars, (v) => Format.dollars(v)],
    ["signedDollars", f.signedDollars, (v) => Format.signedDollars(v)],
    ["price", f.price, (v) => Format.price(v)],
    ["riskPercent", f.riskPercent, (v) => Format.riskPercent(v)],
    ["bufferPercent", f.bufferPercent, (v) => Format.bufferPercent(v)],
    ["signedPercent", f.signedPercent, (v) => Format.signedPercent(v)],
    ["percent", f.percent, (v) => Format.percent(v)],
    ["fundingPercent", f.fundingPercent, (v) => Format.fundingPercent(v)],
    ["compactDollars", f.compactDollars, (v) => Format.compactDollars(v)],
    ["effectiveLeverage", f.effectiveLeverage, (v) => Format.effectiveLeverage(v)],
  ];
  for (const [name, cases, formatter] of plain) {
    describe(name, () => {
      for (const c of cases) {
        it(`${c.id}: ${c.input} reads ${c.expected}`, () => expect(formatter(d(c.input))).toBe(c.expected));
      }
    });
  }

  describe("liquidationPrice", () => {
    for (const c of f.liquidationPrice) {
      it(`${c.id}: ${c.direction} ${c.input} reads ${c.expected}`, () =>
        expect(Format.liquidationPrice(d(c.input), direction(c.direction))).toBe(c.expected));
    }
  });

  describe("whole numbers and scales", () => {
    for (const c of f.leverage) it(c.id, () => expect(Format.leverage(c.input)).toBe(c.expected));
    for (const c of f.quantity) it(c.id, () => expect(Format.quantity(d(c.input), c.asset)).toBe(c.expected));
    for (const c of f.priceScale) it(c.id, () => expect(Format.priceScale(d(c.input))).toBe(c.expected));
  });

  describe("region separators", () => {
    const formatters: Record<string, (v: Decimal, extra: readonly string[], s: Separators) => string> = {
      dollars: (v, _, s) => Format.dollars(v, s),
      signedDollars: (v, _, s) => Format.signedDollars(v, s),
      price: (v, _, s) => Format.price(v, s),
      liquidationPrice: (v, extra, s) => Format.liquidationPrice(v, direction(extra[0]), s),
      riskPercent: (v, _, s) => Format.riskPercent(v, s),
      signedPercent: (v, _, s) => Format.signedPercent(v, s),
      compactDollars: (v, _, s) => Format.compactDollars(v, s),
      quantity: (v, extra, s) => Format.quantity(v, extra[0] ?? "", s),
      effectiveLeverage: (v, _, s) => Format.effectiveLeverage(v, s),
      fundingPercent: (v, _, s) => Format.fundingPercent(v, s),
    };
    for (const c of f.separators) {
      it(`${c.id} reads ${c.expected}`, () => {
        const formatter = formatters[c.formatter];
        if (!formatter) throw new Error(`No formatter ${c.formatter}`);
        const extra = "extra" in c ? c.extra : [];
        expect(formatter(d(c.input), extra, separators(c.separators))).toBe(c.expected);
        expect(formatter(d(c.input), extra, Format.US_SEPARATORS)).toBe(c.expectedUS);
      });
    }
  });
});

type NumericCase = { id: string; expected: string; scale: number } & Record<string, unknown>;

function eachNumeric(cases: readonly NumericCase[], compute: (c: NumericCase) => Decimal): void {
  for (const c of cases) it(c.id, () => expectScaled(compute(c), c.expected, c.scale, c.id));
}

describe("math", () => {
  const m = vectors.math;
  const int = (value: unknown): number => Number(value);
  describe("size", () => eachNumeric(m.size, (c) => TradingMath.size(d(c.margin), int(c.leverage))));
  describe("marginFromSize", () =>
    eachNumeric(m.marginFromSize, (c) => TradingMath.marginForSize(d(c.size), int(c.leverage))));
  describe("quantity", () => eachNumeric(m.quantity, (c) => TradingMath.quantity(d(c.size), d(c.price))));
  describe("liquidationPrice", () =>
    eachNumeric(m.liquidationPrice, (c) =>
      TradingMath.liquidationPrice(direction(c.direction), d(c.entryPrice), d(c.margin), d(c.size), d(c.maintenanceMarginRate)),
    ));
  describe("distanceToLiquidation", () =>
    eachNumeric(m.distanceToLiquidation, (c) =>
      TradingMath.distanceToLiquidation(direction(c.direction), d(c.markPrice), d(c.liquidationPrice)),
    ));
  describe("bufferLeft", () =>
    eachNumeric(m.bufferLeft, (c) =>
      TradingMath.bufferLeft(direction(c.direction), d(c.entryPrice), d(c.markPrice), d(c.liquidationPrice)),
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
  describe("largestLoss", () => eachNumeric(m.largestLoss, (c) => TradingMath.largestLoss(d(c.margin), d(c.size), mmr)));
  describe("fee", () => eachNumeric(m.fee, (c) => TradingMath.fee(d(c.notional), d(c.rate))));
  describe("fundingPerHour", () =>
    eachNumeric(m.fundingPerHour, (c) => TradingMath.fundingPerHour(direction(c.direction), d(c.size), d(c.ratePerHour))));
  describe("realisedPnL", () =>
    eachNumeric(m.realisedPnL, (c) =>
      TradingMath.realisedPnL(direction(c.direction), d(c.margin), int(c.leverage), d(c.entryPrice), d(c.exitPrice), d(c.feeRate)),
    ));
  describe("effectiveLeverage", () =>
    eachNumeric(m.effectiveLeverage, (c) => TradingMath.effectiveLeverage(d(c.size), d(c.margin))));
  describe("priceMove", () => eachNumeric(m.priceMove, (c) => TradingMath.priceMove(d(c.reviewedPrice), d(c.currentPrice))));
  describe("slippageLimit", () =>
    eachNumeric(m.slippageLimit, (c) => TradingMath.slippageLimit(direction(c.direction), d(c.acceptedPrice), d(c.tolerance))));
});

describe("risk", () => {
  const r = vectors.risk;

  it("uses the thresholds of the spec", () => {
    expect(RISK_RULE.bufferSafeAbove.equals(d(r.thresholds.buffer.safeAbove))).toBe(true);
    expect(RISK_RULE.bufferDangerBelow.equals(d(r.thresholds.buffer.dangerBelow))).toBe(true);
    expect(RISK_RULE.distanceCautionBelow.equals(d(r.thresholds.distance.cautionBelow))).toBe(true);
    expect(RISK_RULE.distanceDangerBelow.equals(d(r.thresholds.distance.dangerBelow))).toBe(true);
    expect(RISK_RULE.bufferBand.equals(d(r.thresholds.band.buffer))).toBe(true);
    expect(RISK_RULE.distanceBand.equals(d(r.thresholds.band.distance))).toBe(true);
  });

  for (const c of r.assessments) {
    it(c.id, () => {
      const a = assessRisk({ distanceToLiquidation: d(c.distance), bufferLeft: d(c.buffer) });
      expect({ ...a, reason: a.reason ?? null }).toEqual(c.expected);
    });
  }

  for (const c of r.freshTicket) {
    it(c.id, () => {
      const distance = TradingMath.moveToLiquidation(c.leverage, mmr);
      const a = assessRisk({ distanceToLiquidation: distance, bufferLeft: d(1) });
      const meter = meterPosition(distance);
      expectScaled(distance, c.expected.distance.value, 8, "distance");
      expect(Format.riskPercent(distance)).toBe(c.expected.distance.display);
      expect(a.state).toBe(c.expected.state);
      expect(a.reason ?? null).toBe(c.expected.reason);
      expectScaled(meter.fraction, c.expected.meter.marker, 8, "marker");
      expect(meter.pinned).toBe(c.expected.meter.pinned);
      expect(Format.meterMarker(meter.fraction)).toBe(c.expected.meter.display);
      expect(a.state !== "safe").toBe(c.expected.highLeverageNotice);
    });
  }

  it(r.freshStates.id, () => {
    const states = r.freshStates.expected.map((_, index) =>
      assessRisk({ distanceToLiquidation: TradingMath.moveToLiquidation(index + 1, mmr), bufferLeft: d(1) }).state,
    );
    expect(states).toEqual(r.freshStates.expected);
  });

  for (const c of r.bandSteps) {
    it(c.id, () => {
      const reading = { distanceToLiquidation: d(c.distance), bufferLeft: d(c.buffer) };
      expect(nextRiskState(state(c.previous), reading)).toBe(c.expected);
    });
  }

  for (const c of vectors.format.meterMarker) {
    it(c.id, () => {
      const meter = meterPosition(d(c.input));
      expect(Format.meterMarker(meter.fraction)).toBe(c.expected);
      expect(meter.pinned).toBe(c.pinned);
    });
  }

  for (const sequence of r.hysteresis) {
    it(sequence.id, () => {
      let previous: RiskState | undefined;
      for (const step of sequence.steps) {
        const position = definedPosition(sequence.positionId, "position" in step ? step.position : {});
        const s = snapshot(position, d(step.mark), rules);
        const recompute = "recompute" in step && step.recompute;
        const next = nextRiskState(recompute ? undefined : previous, s.risk);
        const label = `${sequence.id} at ${step.mark}`;
        expect(next, label).toBe(step.expected.state);
        expect(s.assessment.state, label).toBe(step.expected.fresh);
        expect(riskTransition(previous, next) ?? null, label).toEqual(step.expected.transition);
        expect(Format.riskPercent(s.risk.distanceToLiquidation), label).toBe(step.expected.distance);
        expect(Format.bufferPercent(s.risk.bufferLeft), label).toBe(step.expected.buffer);
        previous = next;
      }
    });
  }
});

describe("positions", () => {
  for (const c of vectors.positions) {
    it(c.id, () => {
      const position = definedPosition(c.positionId);
      const s = snapshot(position, d(c.markPrice), rules);
      const e = c.expected;
      const asset = position.marketSymbol.split("-")[0] ?? "";
      const pairs: Array<[Decimal, { value: string; display: string }, string]> = [
        [s.quantity, e.quantity, Format.quantity(s.quantity, asset)],
        [s.liquidationPrice, e.liquidationPrice, Format.liquidationPrice(s.liquidationPrice, position.direction)],
        [s.unrealisedPnL, e.unrealisedPnL, Format.signedDollars(s.unrealisedPnL)],
        [s.returnOnMargin, e.returnOnMargin, Format.signedPercent(s.returnOnMargin)],
        [s.risk.distanceToLiquidation, e.distanceToLiquidation, Format.riskPercent(s.risk.distanceToLiquidation)],
        [s.risk.bufferLeft, e.bufferLeft, Format.bufferPercent(s.risk.bufferLeft)],
        [s.effectiveLeverage, e.effectiveLeverage, Format.effectiveLeverage(s.effectiveLeverage)],
        [s.largestLoss, e.largestLoss, Format.dollars(s.largestLoss)],
      ];
      for (const [actual, expected, shown] of pairs) {
        expectScaled(actual, expected.value, 8, `${c.id} ${expected.display}`);
        expect(shown).toBe(expected.display);
      }
      expect(position.direction === "long" ? "below" : "above").toBe(e.distanceToLiquidation.side);
      expect(s.isLiquidated).toBe(e.isLiquidated);
      expect({ ...s.assessment, reason: s.assessment.reason ?? null }).toEqual({
        state: e.state,
        reason: e.reason,
        byBuffer: e.byBuffer,
        byDistance: e.byDistance,
      });
      const meter = meterPosition(s.risk.distanceToLiquidation);
      expectScaled(meter.fraction, e.meter.marker, 8, "marker");
      expect(meter.pinned).toBe(e.meter.pinned);
      expect(Format.meterMarker(meter.fraction)).toBe(e.meter.display);
      expectScaled(meterPosition(s.entryGap).fraction, e.meter.entryTick, 8, "entry tick");
    });
  }
});

describe("account", () => {
  const a = vectors.account;
  it(a.id, () => {
    const snapshots = a.positionIds.map((id) => {
      const raw = vectors.positions.find((p) => p.positionId === id);
      if (!raw) throw new Error(`Missing position ${id}`);
      return snapshot(definedPosition(id), d(raw.markPrice), rules);
    });
    const summary = accountSummary(d(a.available), snapshots);
    expect(Format.dollars(summary.marginInPositions)).toBe(a.expected.marginInPositions.display);
    expect(Format.signedDollars(summary.unrealisedPnL)).toBe(a.expected.unrealisedPnL.display);
    expect(Format.dollars(summary.equity)).toBe(a.expected.equity.display);
    expect(summary.equity.equals(d(a.expected.equity.value))).toBe(true);
  });
});

function issueValue(issue: TicketIssue): string | undefined {
  switch (issue.type) {
    case "aboveAvailable":
    case "aboveAvailableWithFee":
      return at8(issue.available);
    case "belowMinimum":
      return at8(issue.minimumMargin);
    case "leverageOutOfRange":
      return String(issue.maximum);
    case "limitPriceMissing":
      return undefined;
    case "limitWrongSide":
      return at8(issue.limitPrice);
    case "takeProfitWrongSide":
    case "stopLossWrongSide":
      return at8(issue.referencePrice);
    case "stopLossBeyondLiquidation":
      return at8(issue.liquidationPrice);
  }
}

const expectedIssues = (issues: ReadonlyArray<{ type: string; value?: string }>) =>
  issues.map((i) => ({ type: i.type, value: i.value === undefined ? undefined : i.type === "leverageOutOfRange" ? i.value : at8(i.value) }));

describe("ticket", () => {
  for (const c of vectors.ticket.validation) {
    it(c.id, () => {
      const ticket: OrderTicket = {
        market: testMarket(c.market, c.marketPrice, c.maxLeverage),
        direction: direction(c.direction),
        kind: orderKind(c.kind),
        amount: c.amount === null ? undefined : d(c.amount),
        amountMode: c.amountMode === "size" ? "size" : "margin",
        leverage: c.leverage,
        autoClose: autoClose(c.autoClose),
      };
      const result = evaluateTicket(ticket, d(c.available), rules);
      expect(result.type).toBe(c.expected.state);
      const issues = result.type === "invalid" ? result.issues : [];
      expect(issues.map((i) => ({ type: i.type, value: issueValue(i) }))).toEqual(expectedIssues(c.expected.issues));
      for (const [index, expected] of c.expected.issues.entries()) {
        if (!("message" in expected)) continue;
        const { needed, message } = expected as { readonly needed?: string; readonly message: string };
        const issue = issues[index];
        if (issue?.type === "limitWrongSide") {
          const { said, fix } = limitPassedText(ticket.market.baseAsset, ticket.direction, issue.limitPrice);
          expect(`${said} ${fix}`).toBe(message);
          continue;
        }
        if (issue?.type !== "aboveAvailableWithFee") throw new Error("Expected the fee issue");
        expect(issue.needed.toFixed(2)).toBe(needed);
        expect(availableNote(issue)).toBe(message);
      }
      const preview = result.type === "empty" ? undefined : result.preview;
      if ("margin" in c.expected && "size" in c.expected && preview) {
        expectScaled(preview.margin, String(c.expected.margin), 8, "margin");
        expectScaled(preview.size, String(c.expected.size), 8, "size");
      }
    });
  }

  for (const c of vectors.ticket.limitStart) {
    it(c.id, () => {
      for (const side of ["long", "short"] as const) {
        const start = limitStart(side, d(c.currentPrice));
        expect({ value: start.toFixed(Format.priceScale(start)), display: Format.price(start) }, side).toEqual(c.expected[side]);
      }
    });
  }

  for (const c of vectors.ticket.previews) {
    it(c.id, () => {
      const ticket: OrderTicket = {
        market: testMarket(c.market, c.marketPrice),
        direction: direction(c.direction),
        kind: orderKind(c.kind),
        amount: d(c.amount),
        amountMode: c.amountMode === "size" ? "size" : "margin",
        leverage: c.leverage,
        autoClose: autoClose(c.autoClose),
      };
      const p = orderPreview(ticket, d(c.amount), rules);
      const e = c.expected;
      const asset = c.market.split("-")[0] ?? "";
      const pairs: Array<[string, Decimal | undefined, { value: string; display: string } | undefined, (v: Decimal) => string]> = [
        ["margin", p.margin, e.margin, (v) => Format.dollars(v)],
        ["size", p.size, e.size, (v) => Format.dollars(v)],
        ["quantity", p.quantity, e.quantity, (v) => Format.quantity(v, asset)],
        ["entryPrice", p.entryPrice, e.entryPrice, (v) => Format.price(v)],
        ["liquidationPrice", p.liquidationPrice, e.liquidationPrice, (v) => Format.liquidationPrice(v, p.direction)],
        ["distance", p.distanceToLiquidation, e.distanceToLiquidation, (v) => Format.riskPercent(v)],
        ["fee", p.fee, e.fee, (v) => Format.dollars(v)],
        ["takeProfitResult", p.takeProfitResult, "takeProfitResult" in e ? e.takeProfitResult : undefined, (v) => Format.signedDollars(v)],
        ["stopLossResult", p.stopLossResult, "stopLossResult" in e ? e.stopLossResult : undefined, (v) => Format.signedDollars(v)],
      ];
      for (const [key, actual, expected, formatter] of pairs) {
        if (expected === undefined) {
          expect(actual, key).toBeUndefined();
          continue;
        }
        if (actual === undefined) throw new Error(`${key} missing`);
        expectScaled(actual, expected.value, 8, key);
        expect(formatter(actual), key).toBe(expected.display);
      }
      expect({ ...p.assessment, reason: p.assessment.reason ?? null }).toEqual({
        state: e.state,
        reason: e.reason,
        byBuffer: e.byBuffer,
        byDistance: e.byDistance,
      });
      expect(p.highLeverageNotice).toBe(e.highLeverageNotice);
      expect(Format.meterMarker(meterPosition(p.distanceToLiquidation).fraction)).toBe(e.meter.display);
    });
  }

  for (const c of vectors.ticket.rememberedLeverage) {
    it(c.id, () => expect(rememberedLeverage(c.lastLeverage ?? undefined, rules)).toBe(c.expected));
  }
});

describe("close", () => {
  for (const c of vectors.close.estimates) {
    it(c.id, () => {
      const s = snapshot(definedPosition(c.positionId), d(c.markPrice), rules);
      const estimate = closeEstimate(s, d(c.share), rules);
      const e = c.expected;
      const pairs: Array<[Decimal, { value: string; display: string }, string]> = [
        [estimate.grossPnL, e.grossPnL, Format.signedDollars(estimate.grossPnL)],
        [estimate.fee, e.fee, Format.dollars(estimate.fee)],
        [estimate.netPnL, e.netPnL, Format.signedDollars(estimate.netPnL)],
        [s.position.margin.times(estimate.share).plus(estimate.netPnL), e.returnedToAvailable, Format.dollars(estimate.returned)],
        [estimate.liquidationPrice, e.liquidationPrice, Format.liquidationPrice(estimate.liquidationPrice, s.position.direction)],
      ];
      for (const [actual, expected, shown] of pairs) {
        expectScaled(actual, expected.value, 8, expected.display);
        expect(shown).toBe(expected.display);
      }
      expectScaled(estimate.remaining.margin, e.remaining.margin, 8, "margin");
      expectScaled(estimate.remaining.size, e.remaining.size, 8, "size");
      expectScaled(estimate.remaining.quantity, e.remaining.quantity, 8, "quantity");
    });
  }

  for (const c of vectors.close.chips) {
    it(c.id, () => {
      const allowed = Object.fromEntries(Object.keys(c.expected).map((share) => [share, canClose(d(c.margin), d(share), rules)]));
      expect(allowed).toEqual(c.expected);
    });
  }
});

describe("add margin", () => {
  const issueValue = (issue: AddMarginIssue) =>
    issue.type === "aboveAvailable" ? at8(issue.available) : at8(issue.maximum);

  for (const c of vectors.addMargin) {
    it(c.id, () => {
      const result = addMargin(definedPosition(c.positionId), d(c.amount), d(c.available), d(c.markPrice), rules);
      expect(result.type).toBe(c.expected.state);
      if (result.type === "empty" || !("margin" in c.expected)) return;
      expect(result.issues.map((i) => ({ type: i.type, value: issueValue(i) }))).toEqual(
        c.expected.issues.map((i) => ({ type: i.type, value: at8(i.value) })),
      );
      expect(result.position.margin.equals(d(c.expected.margin))).toBe(true);
      if (!("before" in c.expected) || !("after" in c.expected)) return;
      for (const [label, s, e] of [
        ["before", result.before, c.expected.before],
        ["after", result.after, c.expected.after],
      ] as const) {
        expectScaled(s.liquidationPrice, e.liquidationPrice.value, 8, `${label} liquidation`);
        expect(Format.liquidationPrice(s.liquidationPrice, s.position.direction)).toBe(e.liquidationPrice.display);
        expectScaled(s.risk.distanceToLiquidation, e.distanceToLiquidation.value, 8, `${label} distance`);
        expect(Format.riskPercent(s.risk.distanceToLiquidation)).toBe(e.distanceToLiquidation.display);
        expectScaled(s.risk.bufferLeft, e.bufferLeft.value, 8, `${label} buffer`);
        expect(Format.bufferPercent(s.risk.bufferLeft)).toBe(e.bufferLeft.display);
        expect(s.assessment.state).toBe(e.state);
      }
      expectScaled(result.after.effectiveLeverage, c.expected.after.effectiveLeverage.value, 8, "effective leverage");
      expect(Format.effectiveLeverage(result.after.effectiveLeverage)).toBe(c.expected.after.effectiveLeverage.display);
      // One rule for the PnL percent: PnL over the margin in the position now.
      expect(Format.signedDollars(result.after.unrealisedPnL)).toBe(c.expected.after.unrealisedPnL.display);
      expectScaled(result.after.returnOnMargin, c.expected.after.returnOnMargin.value, 8, "return on margin");
      expect(Format.signedPercent(result.after.returnOnMargin)).toBe(c.expected.after.returnOnMargin.display);
    });
  }
});

describe("add margin chips", () => {
  for (const c of vectors.addMarginChips) {
    it(c.id, () => {
      const chips = addMarginChips(definedPosition(c.positionId), d(c.markPrice), rules);
      expect(snapshot(definedPosition(c.positionId), d(c.markPrice), rules).assessment.state).toBe(c.expected.state);
      expect(chips.leaveDanger?.toFixed(0)).toBe(c.expected.leaveDanger?.amount);
      expect(chips.reachSafe?.toFixed(0)).toBe(c.expected.reachSafe?.amount);
      if (chips.leaveDanger) expect(`Leave Danger $${chips.leaveDanger.toFixed(0)}`).toBe(c.expected.leaveDanger?.label);
      if (chips.reachSafe) expect(`Clear warning $${chips.reachSafe.toFixed(0)}`).toBe(c.expected.reachSafe?.label);
      // Clear warning first, Leave Danger second; nothing is selected when the sheet opens (the sheet test covers it).
      expect(addMarginChipOrder(chips).map((chip) => chip.label)).toEqual(c.expected.order);
      expect(c.expected.selectedOnOpen).toBeNull();
    });
  }
});

describe("add margin preview", () => {
  for (const c of vectors.addMarginPreview) {
    it(c.id, () => {
      const position = definedPosition(c.positionId);
      const result = addMargin(position, d(c.amount), d("1950.14"), d(c.markPrice), rules);
      if (result.type === "empty") throw new Error("expected a preview");
      expect(Format.liquidationPrice(result.after.liquidationPrice, position.direction)).toBe(c.expected.liquidationPrice);
      expect(Format.riskPercent(result.after.risk.distanceToLiquidation)).toBe(c.expected.distanceToLiquidation);
      expect(Format.bufferPercent(result.after.risk.bufferLeft)).toBe(c.expected.bufferLeft);
      expect(result.after.assessment.state).toBe(c.expected.stateAfter);
      const copy = addMarginPreviewCopy(result.before, result.after);
      expect([copy.cardLines[0], copy.cardLines[1] ?? null]).toEqual(c.expected.cardLines);
      expect(copy.leverageRow).toBe(c.expected.leverageRow);
      expect(copy.stateRow).toBe(c.expected.stateRow);
      expect(c.chip === "reachSafe" ? CLEAR_RULE : null).toBe(c.expected.safeRule);
    });
  }
});

describe("reserved for orders", () => {
  for (const c of vectors.reserve) {
    it(c.id, () => {
      let account: DemoAccount = { available: d(c.startAvailable), positions: c.positionIds.map((id) => definedPosition(id)), orders: [] };
      for (const [index, margin] of c.orderMargins.entries()) {
        const ticket: OrderTicket = {
          market: testMarket("SOL-USD", "180"),
          direction: "long",
          kind: { type: "limit", price: d("180") },
          amountMode: "margin",
          leverage: 5,
          autoClose: {},
        };
        account = placeLimit(account, orderPreview(ticket, d(margin), rules), `order-${index}`);
      }
      const snapshots = account.positions.map((p) => {
        const raw = vectors.positions.find((v) => v.positionId === p.id);
        if (!raw) throw new Error(`Missing position ${p.id}`);
        return snapshot(p, d(raw.markPrice), rules);
      });
      const summary = accountSummary(account.available, snapshots, reservedForOrders(account));
      expect(dollars(summary.available)).toBe(c.expected.available.display);
      expect(dollars(summary.reservedForOrders)).toBe(c.expected.reservedForOrders.display);
      expect(dollars(summary.equity)).toBe(c.expected.equity.display);
    });
  }
});

describe("copy", () => {
  for (const c of vectors.copy.banners) {
    it(c.id, () => {
      const raw = c as { kind: string; share?: string; returned?: string; amount?: string; expected: string };
      const kind: ConfirmationKind =
        raw.kind === "closedPart"
          ? { type: "closedPart", share: d(raw.share), returned: d(raw.returned) }
          : raw.kind === "fundsAdded"
            ? { type: "fundsAdded", amount: d(raw.amount) }
            : raw.kind === "orderCancelled"
              ? { type: "orderCancelled", amount: d(raw.amount) }
              : raw.kind === "autoCloseSet"
                ? { type: "autoCloseSet" }
                : { type: "autoCloseRemoved" };
      expect(confirmationBanner(kind)).toBe(raw.expected);
    });
  }
  for (const c of vectors.copy.secondPosition) {
    it(c.id, () => {
      expect(secondPositionNotice(c.asset, direction(c.direction), c.openCount)).toBe(c.expected);
    });
  }
  for (const c of vectors.copy.marginAdded) {
    it(c.id, () => {
      const position = definedPosition(c.positionId);
      const result = addMargin(position, d(c.amount), d("1950.14"), d("0.2150"), rules);
      if (result.type === "empty") throw new Error("expected a result");
      const { headline, note } = marginAddedResult(d(c.amount), result.after);
      expect(`${headline} ${note}`).toBe(c.expected);
    });
  }
  for (const c of vectors.copy.stateLabel) {
    it(c.id, () => {
      const { assessment } = snapshot(definedPosition(c.positionId), d(c.markPrice), rules);
      expect(assessment.state).toBe(c.expected.state);
      expect(assessment.reason ?? null).toBe(c.expected.reason);
      expect(stateLabel(assessment) ?? null).toBe(c.expected.label);
      expect(rowStateLabel(assessment) ?? null).toBe(c.expected.rowLabel);
      const s = snapshot(definedPosition(c.positionId), d(c.markPrice), rules);
      const line = distanceLine(s.risk.distanceToLiquidation, s.liquidationPrice, s.position.direction);
      const label = rowStateLabel(assessment);
      expect(label ? `${line} · ${label}` : line).toBe(c.expected.rowLine);
    });
  }
});

describe("activity", () => {
  const HOUR = 3_600_000;
  const now = Date.UTC(2026, 11, 21, 12);
  type Raw = { id: string; positionId: string | null; offsetHours: number };
  const entries = (raw: readonly Raw[]) =>
    raw.map((e) => ({ id: e.id, positionId: e.positionId ?? undefined, at: now - e.offsetHours * HOUR }));

  for (const c of vectors.activity.order) {
    it(c.id, () => {
      const ordered = newestFirst(entries(c.entries));
      expect(ordered.map((e) => e.id)).toEqual(c.expected.ids);
      expect(ordered.map((e) => relativeTime(e.at, now))).toEqual(c.expected.times);
    });
  }
  for (const c of vectors.activity.byPosition) {
    it(c.id, () => {
      expect(activityFor(entries(c.entries), c.positionId).map((e) => e.id)).toEqual(c.expected.ids);
    });
  }
  for (const c of vectors.activity.seeded) {
    it(c.id, () => {
      const opened = seededOpenedAt(now).get(c.positionId);
      expect(opened === undefined ? undefined : relativeTime(opened, now)).toBe(c.expected.time);
      expect(SEEDED_OPEN_HOURS[c.positionId]).toBe(c.offsetHours);
      // The open's history row, when the ledger has one, reads the same time.
      const row = seededHistory(now).find((e) => e.id === c.historyRow);
      if (c.historyRow !== null) expect(row && relativeTime(row.at, now)).toBe(c.expected.time);
      expect(`Entry ${Format.price(d(c.entryPrice))} · ${relativeTime(now - c.offsetHours * HOUR, now)}`).toBe(c.expected.rowLine);
    });
  }
  it("seeded ledger matches the web seed (ids, hours and positions)", () => {
    const ledger = vectors.activity.order[0]?.entries ?? [];
    const seeded = seededHistory(now);
    expect(seeded.map((e) => e.id)).toEqual(ledger.map((e) => e.id));
    for (const e of ledger) {
      expect(SEEDED_LEDGER_HOURS[e.id]).toBe(e.offsetHours);
      expect(seeded.find((s) => s.id === e.id)?.positionId).toBe(e.positionId ?? undefined);
    }
  });
});

describe("auto close on the margin now", () => {
  for (const c of vectors.autoCloseMarginNow) {
    it(c.id, () => {
      const position = definedPosition(c.positionId);
      const basis = {
        direction: position.direction,
        referencePrice: d("0.2214"),
        leverage: position.leverage,
        liquidationPrice: d("0"),
        size: position.size,
        entryPrice: position.entryPrice,
        margin: d(c.marginNow),
      };
      if ("target" in c && c.target !== undefined && "price" in c.expected) {
        const exactPrice = exactPriceForReturn(d(c.target), basis);
        expectScaled(exactPrice, c.expected.price.value, 8, "price");
        expect(Format.price(priceForReturn(d(c.target), basis))).toBe(c.expected.price.display);
        const pnl = TradingMath.unrealisedPnLForSize(position.direction, position.size, position.entryPrice, exactPrice);
        expectScaled(pnl, c.expected.result.value, 8, "result");
        expect(Format.signedDollars(pnl)).toBe(c.expected.result.display);
      } else if ("price" in c && c.price !== undefined && "returnOnMargin" in c.expected) {
        const ret = returnForPrice(d(c.price), basis);
        expectScaled(ret, c.expected.returnOnMargin.value, 8, "return");
        expect(Format.signedPercent(ret)).toBe(c.expected.returnOnMargin.display);
        const pnl = TradingMath.unrealisedPnLForSize(position.direction, position.size, position.entryPrice, d(c.price));
        expect(Format.signedDollars(pnl)).toBe(c.expected.result.display);
      } else {
        throw new Error(`unexpected case ${c.id}`);
      }
    });
  }
});

describe("auto close on an open position", () => {
  for (const c of vectors.autoClose) {
    it(c.id, () => {
      const s = snapshot(definedPosition(c.positionId), d(c.markPrice), rules);
      const result = checkPositionAutoClose(s, autoClose(c.autoClose));
      expect(result.issues.map((i) => ({ type: i.type, value: issueValue(i) }))).toEqual(expectedIssues(c.expected.issues));
      expect(
        result.notices.map((n) => ({ type: n.type, value: at8(n.amount), display: Format.signedDollars(n.amount) })),
      ).toEqual(c.expected.notices.map((n) => ({ ...n, value: at8(n.value) })));
    });
  }
});

describe("price moved on review", () => {
  for (const c of vectors.priceMoved) {
    it(c.id, () => {
      const move = TradingMath.priceMove(d(c.reviewedPrice), d(c.currentPrice));
      expectScaled(move, c.expected.move.value, 8, "move");
      expect(Format.percent(move)).toBe(c.expected.move.display);
      expect(move.greaterThanOrEqualTo(d(vectors.rules.priceMovedThreshold))).toBe(c.expected.moved);
      const at = (side: Direction) =>
        orderPreview(
          {
            market: testMarket("SOL-USD", c.currentPrice),
            direction: side,
            kind: { type: "market" },
            amountMode: "margin",
            leverage: c.leverage,
            autoClose: {},
          },
          d(c.margin),
          rules,
        );
      expect(Format.liquidationPrice(at("long").liquidationPrice, "long")).toBe(c.expected.liquidationLong);
      expect(Format.liquidationPrice(at("short").liquidationPrice, "short")).toBe(c.expected.liquidationShort);
    });
  }
});

describe("order flow", () => {
  const previewAt = (kind: OrderKind, price: string) =>
    orderPreview(
      {
        market: testMarket("SOL-USD", price, 25),
        direction: "long",
        kind,
        amountMode: "margin",
        leverage: 5,
        autoClose: {},
      },
      d("70"),
      rules,
    );
  const simple = new Set(["acceptNewPrice", "confirm", "filled", "rejected", "notSent", "timedOut", "found", "absent", "lookupExpired", "retry", "edit"]);

  for (const c of vectors.orderFlow) {
    it(c.id, () => {
      const kind: OrderKind = c.kind === "limit" ? { type: "limit", price: d("180.00") } : { type: "market" };
      let flow: OrderFlowState = EDITING;
      for (const raw of c.events) {
        const [name = "", argument] = raw.split(":");
        let event: OrderFlowEvent;
        if (name === "review") event = { type: "review", preview: previewAt(kind, "187.01") };
        else if (name === "priceUpdated") event = { type: "priceUpdated", preview: previewAt(kind, argument ?? "187.01") };
        else if (simple.has(name)) event = { type: name } as OrderFlowEvent;
        else throw new Error(`Unknown event ${name}`);
        flow = reduceOrderFlow(flow, event);
      }
      const label = flow.type === "completed" ? `completed.${flow.outcome.type}` : flow.type;
      expect(label).toBe(c.expected);
      expect(nothingCharged(flow)).toBe(c.nothingCharged);
      if ("expectedEntryPrice" in c) {
        if (flow.type !== "reviewing") throw new Error("expected a review");
        expect(flow.preview.entryPrice.equals(d(c.expectedEntryPrice))).toBe(true);
      }
    });
  }

  it("sends the order with the slippage limit from the accepted price", () => {
    const flow = reduceOrderFlow(reduceOrderFlow(EDITING, { type: "review", preview: previewAt({ type: "market" }, "187.01") }), {
      type: "confirm",
    });
    if (flow.type !== "submitting") throw new Error("expected submitting");
    const limit = vectors.math.slippageLimit.find((c) => c.direction === "long");
    expectScaled(flow.limitPrice, limit?.expected ?? "", 8, "limit");
  });
});

describe("amount input", () => {
  const { limits } = vectors.amountInput;
  const toKey = (key: string): AmountKey =>
    key === "." ? { type: "decimalSeparator" } : key === "delete" ? { type: "delete" } : { type: "digit", digit: Number(key) };

  for (const c of vectors.amountInput.keys) {
    it(c.id, () => {
      let input = AmountInput.amountInput(limits.maxIntegerDigits, limits.maxFractionDigits);
      for (const key of c.keys) input = AmountInput.press(input, toKey(key)).state;
      expect(input.text).toBe(c.expectedText);
      expect(AmountInput.display(input)).toBe(c.expectedDisplay);
      expect(AmountInput.display(input, separators("commaDecimal"))).toBe(c.expectedDisplayCommaDecimal);
    });
  }

  for (const c of vectors.amountInput.paste) {
    it(`${c.id}: "${c.input}"`, () => {
      const initial = AmountInput.amountInput(limits.maxIntegerDigits, limits.maxFractionDigits);
      const result = AmountInput.paste(initial, c.input, separators(c.separators));
      expect(result.accepted).toBe(c.expectedText !== null);
      expect(result.state.text).toBe(c.expectedText ?? "");
    });
  }
});

describe("feed", () => {
  it(vectors.feed.splitMix64.id, () => {
    const generator = new SeededGenerator(BigInt(vectors.feed.splitMix64.seed));
    const values = vectors.feed.splitMix64.first.map(() => generator.next().toString());
    expect(values).toEqual(vectors.feed.splitMix64.first);
  });

  // The second walk starts on the $1 and $0.1 band edges and crosses each one and back.
  for (const walk of [vectors.feed.priceWalk, vectors.feed.priceWalkAcrossBands]) {
    it(walk.id, () => {
      const markets = walk.markets.map((m) => ({ symbol: m.symbol, price: d(m.price) }));
      const demo = new DemoPriceWalk(markets, BigInt(walk.seed), walk.maxStepBasisPoints);
      for (const expected of walk.steps) {
        const ticks = demo.next();
        expect(ticks.map((t) => ({ symbol: t.symbol, price: t.price.toFixed(), sequence: t.sequence }))).toEqual(
          expected.map((t) => ({ ...t, price: exact(t.price).toFixed() })),
        );
      }
    });
  }
});

describe("live mode", () => {
  const live = vectors.live;
  const oneTier = (maxLeverage: number): MarginTier[] => [{ lowerBound: d("0"), maxLeverage }];

  for (const c of live.maintenanceRate) {
    it(c.id, () => expectScaled(maintenanceRate(c.maxLeverage), c.expected, 8, c.id));
  }

  for (const c of live.liquidation) {
    it(c.id, () => {
      const rules = liveRules(oneTier(c.maxLeverage));
      const line = liquidation(rules, direction(c.direction), d(c.entryPrice), d(c.margin), d(c.size));
      expectScaled(line.price, c.expected.liquidationPrice, 8, "liquidation price");
      expectScaled(line.largestLoss, c.expected.largestLoss, 8, "largest loss");
      if (c.expected.display !== null) {
        expect(Format.liquidationPrice(line.price, direction(c.direction))).toBe(c.expected.display);
      }
    });
  }

  const tiersOf = (rows: ReadonlyArray<{ lowerBound: string; maxLeverage: number }>): MarginTier[] =>
    rows.map((row) => ({ lowerBound: d(row.lowerBound), maxLeverage: row.maxLeverage }));

  for (const c of live.tiers) {
    it(c.id, () => {
      const priced = pricedTiers(tiersOf(c.tiers));
      if (typeof c.expected === "string") {
        expectScaled(maintenanceMargin(priced, d(c.positionValue)), c.expected, 2, c.id);
      } else {
        expect(priced.map((tier) => tier.maxLeverage)).toEqual(c.expected.map((row) => row.maxLeverage));
        c.expected.forEach((row, index) => {
          const tier = priced[index];
          if (tier === undefined) throw new Error(`tier ${index}`);
          expectScaled(tier.rate, row.rate, 8, "rate");
          expectScaled(tier.deduction, row.deduction, 2, "deduction");
        });
      }
    });
  }

  for (const c of live.tieredLiquidation) {
    it(c.id, () => {
      const tiers = tiersOf(c.tiers);
      const side = direction(c.direction);
      const line = liquidation(liveRules(tiers), side, d(c.entryPrice), d(c.margin), d(c.size));
      expectScaled(line.price, c.expected.liquidationPrice, 8, "liquidation price");
      expectScaled(line.largestLoss, c.expected.largestLoss, 8, "largest loss");
      expect(Format.liquidationPrice(line.price, side)).toBe(c.expected.display);
      const venue = venueLiquidation(side, d(c.entryPrice), d(c.margin), d(c.size), pricedTiers(tiers));
      expect(venue.tier.maxLeverage).toBe(c.expected.tierMaxLeverage);
    });
  }

  for (const c of live.fee) {
    it(c.id, () => expectScaled(TradingMath.fee(d(c.notional), LIVE_FEE_RATE), c.expected, 8, c.id));
  }

  it("uses the live rules of the vectors", () => {
    expect(LIVE_FEE_RATE.equals(d(live.rules.feeRate))).toBe(true);
    expect(STALE_AFTER_MS).toBe(live.rules.staleAfterMs);
  });

  for (const c of live.rememberedLeverage) {
    it(c.id, () => {
      const last = c.lastLeverage === null ? undefined : c.lastLeverage;
      expect(rememberedLeverageUnder(last, c.maxLeverage, liveRules(oneTier(c.maxLeverage)))).toBe(c.expected);
    });
  }

  const venueBody = (assets: ReadonlyArray<{ name: string; isDelisted?: boolean; markPx?: string | null; prevDayPx?: string }>) => [
    {
      universe: assets.map((a) => ({ name: a.name, szDecimals: 2, maxLeverage: 10, ...(a.isDelisted ? { isDelisted: true } : {}) })),
      marginTables: [],
    },
    assets.map((a) => ({ markPx: a.markPx === undefined ? "1.00" : a.markPx, prevDayPx: a.prevDayPx ?? "1.00" })),
  ];

  for (const c of live.markets) {
    it(c.id, () => expect(listedMarkets(parseMetaAndAssetCtxs(venueBody(c.universe))).map((m) => m.symbol)).toEqual(c.expected));
  }

  for (const c of live.movers) {
    it(c.id, () => {
      const { gainers, losers } = gainersAndLosers(listedMarkets(parseMetaAndAssetCtxs(venueBody(c.markets))));
      expect({ gainers: gainers.map((m) => m.baseAsset), losers: losers.map((m) => m.baseAsset) }).toEqual(c.expected);
    });
  }

  for (const c of live.stale) {
    it(c.id, () => {
      let freshness: Freshness | undefined;
      for (const step of c.steps) {
        if (step.event === "mark") {
          const arrived = freshness === undefined ? { freshness: fresh(step.at), restoredFrom: undefined } : markArrived(freshness, step.at);
          freshness = arrived.freshness;
          expect(arrived.restoredFrom).toBe(step.restoredFrom);
        } else if (freshness !== undefined) {
          freshness = step.event === "close" ? connectionLost(freshness) : age(freshness, step.at);
        }
        expect(freshness !== undefined && isStale(freshness) ? "stale" : "live", `${step.event} at ${step.at}`).toBe(step.expected);
        if (step.staleSince !== undefined) expect(freshness?.staleSince).toBe(step.staleSince);
      }
    });
  }

  for (const c of live.backoff) it(c.id, () => expect(reconnectDelay(c.attempt)).toBe(c.expectedMs));

  for (const c of live.gap) {
    it(c.id, () => {
      const outcome = liquidationDuringGap(direction(c.direction), d(c.liquidationPrice), {
        staleSince: c.staleSince,
        restoredAt: c.restoredAt,
        firstRestoredMark: d(c.firstRestoredMark),
        candles: c.candles.map((k) => ({ openTime: k.openTime, closeTime: k.closeTime, low: d(k.low), high: d(k.high) })),
      });
      const expected = c.expected;
      if (!expected.liquidated) {
        expect(outcome).toEqual({ liquidated: false });
      } else {
        expect(outcome).toEqual({ liquidated: true, price: d(expected.price), at: expected.at, basis: expected.basis });
      }
    });
  }

  for (const c of live.high24h) {
    it(c.id, () => {
      const candles = c.candles.map((k) => ({ openTime: k.openTime, closeTime: k.closeTime, open: d(k.low), close: d(k.low), low: d(k.low), high: d(k.high) }));
      expect(high24h(candles, c.now)?.toFixed()).toBe(exact(c.expected).toFixed());
    });
  }
});

describe("demoAccount", () => {
  for (const scenario of vectors.demoAccount) {
    it(`${scenario.id}: every step settles in cents`, () => {
      let account: DemoAccount = {
        available: d(scenario.start.available),
        positions: scenario.start.positionIds.map((id) => definedPosition(id)),
        orders: [],
      };
      const preview = (raw: { marketSymbol: string; direction: string; margin: string; leverage: number; entryPrice?: string; limitPrice?: string }) => {
        const price = raw.limitPrice ?? raw.entryPrice ?? "0";
        const ticket: OrderTicket = {
          market: testMarket(raw.marketSymbol, price),
          direction: direction(raw.direction),
          kind: raw.limitPrice ? { type: "limit", price: d(raw.limitPrice) } : { type: "market" },
          amountMode: "margin",
          leverage: raw.leverage,
          autoClose: {},
        };
        return orderPreview(ticket, d(raw.margin), rules);
      };
      for (const [index, step] of scenario.steps.entries()) {
        const raw = step as Record<string, unknown> & { op: string; expected: Record<string, unknown> };
        if (raw.op === "open") account = openPosition(account, preview(raw as never), String(raw.positionId));
        else if (raw.op === "placeLimit") account = placeLimit(account, preview(raw as never), String(raw.orderId));
        else if (raw.op === "cancelLimit") account = cancelLimit(account, String(raw.orderId));
        else if (raw.op === "close") account = closePosition(account, String(raw.positionId), d(String(raw.share)), d(String(raw.markPrice)), rules)?.account ?? account;
        else if (raw.op === "addMargin") account = addMarginTo(account, String(raw.positionId), d(String(raw.amount)));
        else if (raw.op === "credit") account = credit(account, d(String(raw.amount)));
        else if (raw.op === "debit") account = debit(account, d(String(raw.amount)));
        else if (raw.op === "marks") {
          const ids = [...(raw.newPositionIds as string[])];
          const marks = new Map(Object.entries(raw.marks as Record<string, string>).map(([k, v]) => [k, d(v)] as const));
          const result = applyMarks(account, marks, rules, () => ids.shift() ?? "unexpected");
          account = result.account;
          expect(result.events.filled.map((f) => f.order.id), `step ${index}`).toEqual(raw.expected.filled);
          const ended = (raw.expected.ended as Array<{ positionId: string; kind: string; price: string; result: string; returned: string }>).map((e) => ({
            positionId: e.positionId,
            kind: e.kind,
            price: at8(e.price),
            result: d(e.result).toFixed(2),
            returned: d(e.returned).toFixed(2),
          }));
          expect(
            result.events.endings.map((e) => ({ positionId: e.positionId, kind: e.kind, price: at8(e.price), result: e.result.toFixed(2), returned: e.returned.toFixed(2) })),
            `step ${index}`,
          ).toEqual(ended);
        } else throw new Error(`Unknown step ${raw.op}`);
        expect(account.available.toFixed(2), `step ${index} ${raw.op}`).toBe(raw.expected.available);
        expect(dollars(account.available)).toBe(raw.expected.availableDisplay);
        expect(account.positions.length, `step ${index}`).toBe(raw.expected.positions);
        expect(account.orders.length, `step ${index}`).toBe(raw.expected.orders);
      }
    });
  }
});

// ---------- pending writes, away events, Home delayed, ticket side, meter style ----------

const seededAccount = (orders: readonly string[] = []): DemoAccount => {
  let account: DemoAccount = { available: d("1950.14"), positions: DEMO_IDS.map((id) => definedPosition(id)), orders: [] };
  for (const [i, margin] of orders.entries()) account = placeLimit(account, limitPreview(margin), `order-${i + 1}`);
  return account;
};
const DEMO_IDS = ["demo-sol-long", "demo-eth-short", "demo-doge-long"];
const SEEDED_MARKS: Record<string, string> = { "SOL-USD": "187.01", "ETH-USD": "3790.12", "DOGE-USD": "0.2214" };
function solTicket(kind: "market" | "limit", direction: Direction = "long", leverage = 5): OrderTicket {
  return {
    market: testMarket("SOL-USD", kind === "limit" ? "180.00" : "187.01", 25),
    direction,
    kind: kind === "limit" ? { type: "limit", price: d("180.00") } : { type: "market" },
    amountMode: "margin",
    leverage,
    autoClose: {},
  };
}
const limitPreview = (margin: string) => orderPreview(solTicket("limit", "long"), d(margin), rules);
function equityOf(account: DemoAccount, marks: Record<string, string> = {}): Decimal {
  const all = { ...SEEDED_MARKS, ...marks };
  const snapshots = account.positions.map((p) => snapshot(p, d(all[p.marketSymbol] ?? "0"), rules));
  return accountSummary(account.available, snapshots, reservedForOrders(account), heldWhileChecking(account)).equity;
}
function requestFrom(raw: Record<string, unknown>): PendingRequest {
  const kind = String(raw.kind);
  if (kind === "open" || kind === "limit") {
    const ticket = solTicket(kind === "limit" ? "limit" : "market", direction(raw.direction), Number(raw.leverage));
    return { kind, preview: orderPreview(ticket, d(raw.margin), rules) };
  }
  if (kind === "close") return { kind, positionId: String(raw.positionId), share: d(raw.share), markPrice: d(raw.markPrice), returned: d(raw.returned) };
  if (kind === "addMargin") return { kind, positionId: String(raw.positionId), amount: d(raw.amount) };
  if (kind === "cancel") return { kind, orderId: String(raw.orderId), amount: d(raw.amount) };
  if (kind === "send") return { kind, amount: d(raw.amount), fee: d(raw.fee), address: String(raw.address) };
  return { kind: "addFunds", amount: d(raw.amount) };
}

describe("pending writes", () => {
  for (const c of vectors.pendingWrite.lifecycle) {
    it(c.id, () => {
      const start = seededAccount(c.request.kind === "cancel" ? ["70"] : []);
      expect(start.available.toFixed(2)).toBe(c.start.available);
      const request = requestFrom(c.request);
      const held = holdPending(start, request, "pending-1", 0);
      expect(held.available.toFixed(2)).toBe(c.expected.during.available);
      expect(heldWhileChecking(held).toFixed(2)).toBe(c.expected.during.held);
      expect(equityOf(held).toFixed(2)).toBe(c.expected.during.equity);
      let after = held;
      let banner: ReturnType<typeof pendingBanner> | undefined;
      if (c.outcome === "stillChecking") after = markStillChecking(held, "pending-1");
      else {
        const resolved = resolvePending(held, "pending-1", c.outcome as "filled" | "rejected" | "notSent", rules);
        if (!resolved) throw new Error("not resolved");
        after = resolved.account;
        banner = pendingBanner(resolved.pending, c.outcome as "filled" | "rejected" | "notSent");
        // One Wallet row explains the whole change since before the write was sent; a refused write has none.
        const row = c.outcome === "filled" ? resolvedRow(held, resolved.pending, rules) : undefined;
        expect((row?.amount ?? d("0")).toFixed(2)).toBe(after.available.minus(start.available).toFixed(2));
      }
      expect(after.available.toFixed(2)).toBe(c.expected.after.available);
      expect(reservedForOrders(after).toFixed(2)).toBe(c.expected.after.reserved);
      expect(heldWhileChecking(after).toFixed(2)).toBe(c.expected.after.held);
      expect(equityOf(after).toFixed(2)).toBe(c.expected.after.equity);
      expect(after.positions.length).toBe(c.expected.after.positions);
      expect((after.pending ?? []).length).toBe(c.expected.after.pending);
      if (c.outcome === "stillChecking") expect(after.pending?.[0]?.status).toBe("stillChecking");
      if ("margin" in c.expected.after) {
        const id = c.request.kind === "close" ? "demo-sol-long" : "demo-doge-long";
        expect(after.positions.find((p) => p.id === id)?.margin.toFixed(2)).toBe(c.expected.after.margin);
      }
      expect(banner ?? null).toEqual(c.expected.banner);
    });
  }
  for (const c of vectors.pendingWrite.resolution) {
    it(c.id, () => {
      const result = resolveByLookups(c.submittedAt, c.unknownAt, c.lookups as never, c.rules);
      expect({ status: result.status, at: result.at, lookupEveryMs: result.lookupEveryMs ?? null }).toEqual(c.expected);
    });
  }
  for (const c of vectors.pendingWrite.lateClose) {
    it(c.id, () => {
      const start = seededAccount();
      expect(start.available.toFixed(2)).toBe(c.start.available);
      const held = holdPending(start, requestFrom(c.request), "pending-1", 0);
      expect(held.pending?.map((p) => pendingLines(p).detail)).toEqual([c.expected.line]);
      // The marks move before the answer: the close keeps the price of its fill.
      const marks = c.marksAtAnswer as Record<string, string>;
      const moved = applyMarks(held, new Map(Object.entries(marks).map(([k, v]) => [k, d(v)] as const)), rules, () => "unexpected");
      expect(moved.events).toEqual({ filled: [], cancelled: [], limits: [], endings: [] });
      const resolved = resolvePending(moved.account, "pending-1", c.outcome as "filled", rules);
      if (!resolved) throw new Error("not resolved");
      const report = resolutionReport(moved.account, resolved.pending, c.outcome as "filled", rules);
      expect(report.row?.amount.toFixed(2)).toBe(c.expected.returned);
      expect(resolved.account.available.toFixed(2)).toBe(c.expected.available);
      expect(resolved.account.positions.length).toBe(c.expected.positions);
      expect(equityOf(resolved.account, marks).toFixed(2)).toBe(c.expected.equity);
      expect(report.banner).toEqual(c.expected.banner);
    });
  }
  for (const c of vectors.pendingWrite.nothingLeft) {
    it(c.id, () => {
      const start = seededAccount("order" in c.request && c.request.order ? [c.request.order.margin] : []);
      const held = holdPending(start, requestFrom(c.request), "pending-1", 0);
      const marks = c.marksWhileUnknown as Record<string, string>;
      const { account: during, events } = applyMarks(held, new Map(Object.entries(marks).map(([k, v]) => [k, d(v)] as const)), rules, () => "filled-1");
      if (c.ended.kind === "limitFilled") expect(events.filled.map((f) => [f.order.id, f.positionId])).toEqual([[c.ended.orderId, c.ended.positionId]]);
      else expect(events.endings.map((e) => [e.kind, e.positionId, e.returned.toFixed(2)])).toEqual([[c.ended.kind, c.ended.positionId, c.ended.returned]]);
      expect(during.available.toFixed(2)).toBe(c.expected.during.available);
      expect(heldWhileChecking(during).toFixed(2)).toBe(c.expected.during.held);
      const expected = c.expected.after;
      // The same whatever the answer; the case names one.
      for (const outcome of ["filled", "rejected", "notSent"] as const) {
        const resolved = resolvePending(during, "pending-1", outcome, rules);
        if (!resolved) throw new Error("not resolved");
        const after = resolved.account;
        expect({
          available: after.available.toFixed(2),
          held: heldWhileChecking(after).toFixed(2),
          reserved: reservedForOrders(after).toFixed(2),
          positions: after.positions.length,
          equity: equityOf(after, marks).toFixed(2),
        }).toEqual(expected);
        const report = resolutionReport(during, resolved.pending, outcome, rules);
        expect(report.banner ?? null).toEqual(c.expected.banner);
        expect(report.row).toBeUndefined();
        expect(report.notCompleted === undefined ? [] : [{ title: report.notCompleted, amount: "0.00", display: dollars(d("0")) }]).toEqual(c.expected.rows);
      }
    });
  }
  for (const c of vectors.pendingWrite.duplicate) {
    it(c.id, () => {
      let account = seededAccount();
      for (const [i, raw] of c.pending.entries()) account = holdPending(account, requestFrom(raw as Record<string, unknown>), `p-${i}`, 0);
      const raw = c.candidate as Record<string, unknown>;
      const candidate =
        raw.kind === "order"
          ? { kind: "order" as const, marketSymbol: String(raw.marketSymbol), direction: direction(raw.direction), orderType: raw.orderType === "limit" ? ("limit" as const) : ("market" as const), margin: d(raw.margin), leverage: Number(raw.leverage) }
          : raw.kind === "send"
            ? { kind: "send" as const, amount: d(raw.amount), address: String(raw.address) }
            : { kind: "positionWrite" as const, positionId: String(raw.positionId) };
      const verdict = duplicateCheck(account.pending ?? [], candidate);
      expect(verdict).toBe(c.expected.verdict);
      const notice =
        candidate.kind === "order"
          ? duplicateNotice(verdict, "SOL", candidate.direction)
          : candidate.kind === "send" && verdict === "blocked"
            ? duplicateSendNotice(candidate.amount, shortAddress((account.pending ?? []).flatMap((x) => (x.kind === "send" ? [x.address] : []))[0] ?? ""))
            : undefined;
      expect(notice ?? null).toBe(c.expected.notice);
    });
  }
});

describe("home actions", () => {
  for (const c of vectors.homeActions) {
    it(c.id, () => {
      const all = seededAccount();
      const account: DemoAccount = { ...all, available: d(c.available), positions: all.positions.filter((p) => (c.positionIds as string[]).includes(p.id)) };
      const equity = equityOf(account);
      expect(equity.toFixed(2)).toBe(c.expected.equity);
      expect(dollars(equity)).toBe(c.expected.equityDisplay);
      expect(homeActions(equity)).toEqual(c.expected.actions);
      expect(homeCaption(equity, account.available) ?? null).toBe(c.expected.caption);
    });
  }
});

describe("away events", () => {
  for (const c of vectors.awayEvent) {
    it(c.id, () => {
      if (!("marks" in c)) {
        const raw = c as { riskiestState: string; event: boolean | number; eventSeen: boolean; eventAgeHours: number; expected: { slot: string; homeLine?: string } };
        const now = 100 * 3_600_000;
        const one = (i: number): AwayEvent => ({ positionId: `p${i}`, marketSymbol: "DOGE-USD", direction: "long", kind: "liquidated", price: d("0.2118"), returned: d("0"), at: now - raw.eventAgeHours * 3_600_000, seen: raw.eventSeen });
        const count = raw.event === true ? 1 : raw.event === false ? 0 : raw.event;
        const events = Array.from({ length: count }, (_, i) => one(i));
        const state = raw.riskiestState === "safe" ? undefined : { positionId: "x", state: raw.riskiestState as RiskState };
        const slot = homeSlot(state, events, now);
        expect(slot.kind).toBe(raw.expected.slot);
        if (raw.expected.homeLine && slot.kind === "away") expect(awayHomeLine(slot.events)).toBe(raw.expected.homeLine);
        return;
      }
      const marks = new Map(Object.entries({ ...SEEDED_MARKS, ...c.marks }).map(([k, v]) => [k, d(v)] as const));
      const { account, events } = applyMarks(seededAccount(), new Map(Object.entries(c.marks).map(([k, v]) => [k, d(v)] as const)), rules, () => "none");
      const ending = events.endings.find((e) => e.positionId === c.positionId);
      if (!ending) throw new Error("no ending");
      const event = awayEventFrom(ending, 0);
      if (!event) throw new Error("no event");
      expect(event.kind).toBe(c.expected.kind);
      expect(event.kind === "liquidated" ? Format.liquidationPrice(event.price, event.direction) : Format.price(event.price)).toBe(c.expected.price);
      expect(event.returned.toFixed(2)).toBe(c.expected.returned);
      expect(account.available.toFixed(2)).toBe(c.expected.available);
      const snapshots = account.positions.map((p) => snapshot(p, marks.get(p.marketSymbol) ?? d("0"), rules));
      expect(accountSummary(account.available, snapshots).equity.toFixed(2)).toBe(c.expected.equity);
      expect(awayBanner(event)).toBe(c.expected.banner);
      expect(awayHomeLine([event])).toBe(c.expected.homeLine);
    });
  }
});

describe("Home delayed", () => {
  for (const c of vectors.homeDelayed) {
    it(c.id, () => {
      if ("usedSymbols" in c) {
        const now = 1_000_000;
        const ages = c.readingAgeSeconds as Record<string, number>;
        const stale = c.staleSymbols ?? [];
        const result = homeDelayed(c.usedSymbols, (s) => stale.includes(s), c.feedError === true, (s) => (ages[s] === undefined ? undefined : now - ages[s] * 1000), now);
        expect(result.delayed).toBe(c.expected.delayed);
        expect(result.ageMs === undefined ? null : result.ageMs / 1000).toBe(c.expected.ageSeconds);
        return;
      }
      expect(homeRiskText(c.ticker, c.distance, c.delayed)).toBe(c.expected.text);
      expect(homeRiskAction(c.state as "danger" | "caution", c.delayed)).toBe(c.expected.action);
    });
  }
});

describe("ticket side", () => {
  for (const c of vectors.ticketSide) {
    it(c.id, () => {
      const ticket: OrderTicket = {
        market: testMarket("SOL-USD", c.ticket.marketPrice, c.ticket.maxLeverage),
        direction: direction(c.ticket.direction),
        kind: { type: "market" },
        amountMode: "margin",
        leverage: c.ticket.leverage,
        autoClose: autoClose(c.ticket.autoClose as { takeProfit?: string; stopLoss?: string }),
      };
      const sides = new Map(Object.entries(c.openSides));
      const before = orderPreview(ticket, d(c.ticket.amount), rules);
      expect(Format.liquidationPrice(before.liquidationPrice, before.direction)).toBe(c.expected.before.liquidationPrice);
      expect(Format.riskPercent(before.distanceToLiquidation)).toBe(c.expected.before.distanceToLiquidation);
      expect(openCount(sides, "SOL-USD", ticket.direction)).toBe(c.expected.before.openCount);
      const switched = switchSide(ticket, direction(c.to));
      const after = orderPreview(switched.ticket, d(c.ticket.amount), rules);
      expect(switched.ticket.leverage).toBe(c.expected.leverage);
      expect(after.margin.toFixed(0)).toBe(c.expected.amount);
      expect(Format.liquidationPrice(after.liquidationPrice, after.direction)).toBe(c.expected.after.liquidationPrice);
      expect(Format.riskPercent(after.distanceToLiquidation)).toBe(c.expected.after.distanceToLiquidation);
      expect(openCount(sides, "SOL-USD", switched.ticket.direction)).toBe(c.expected.after.openCount);
      expect(switched.ticket.autoClose).toEqual(c.expected.autoClose);
      expect(switched.notice ?? null).toBe(c.expected.notice);
    });
  }
});

describe("meter style", () => {
  const [widths, named] = vectors.meterStyle;
  it(widths?.id ?? "meterStyle.state-widths", () => {
    const e = widths?.expected as { safe: unknown; caution: unknown; danger: unknown; stepMs: number; surfaces: string[] };
    expect(METER_STYLE.safe).toEqual(e.safe);
    expect(METER_STYLE.caution).toEqual(e.caution);
    expect(METER_STYLE.danger).toEqual(e.danger);
    expect(METER_STEP_MS).toBe(e.stepMs);
    expect([...METER_SURFACES]).toEqual(e.surfaces);
  });
  it(named?.id ?? "meterStyle.named-figures", () => {
    const cases = named?.expected as Array<{ case: string; figure: string; state: RiskState }>;
    const ticketAt = (symbol: string, price: string, leverage: number, max: number) =>
      orderPreview({ market: testMarket(symbol, price, max), direction: "long", kind: { type: "market" }, amountMode: "margin", leverage, autoClose: {} }, d("70"), rules);
    const doge = definedPosition("demo-doge-long");
    const at = (amount: string) => {
      const r = addMargin(doge, d(amount), d("1950.14"), d("0.2150"), rules);
      if (r.type === "empty") throw new Error("empty");
      return r;
    };
    const figures: Record<string, { distance: Decimal; state: RiskState }> = {
      "SOL $70 5X": { distance: ticketAt("SOL-USD", "187.01", 5, 25).distanceToLiquidation, state: ticketAt("SOL-USD", "187.01", 5, 25).assessment.state },
      "SOL $70 25X": { distance: ticketAt("SOL-USD", "187.01", 25, 25).distanceToLiquidation, state: ticketAt("SOL-USD", "187.01", 25, 25).assessment.state },
      "BTC $70 80X": { distance: ticketAt("BTC-USD", "118142.72", 80, 80).distanceToLiquidation, state: ticketAt("BTC-USD", "118142.72", 80, 80).assessment.state },
      "DOGE at $0.2150": { distance: at("27").before.risk.distanceToLiquidation, state: at("27").before.assessment.state },
      "Leave Danger $27": { distance: at("27").after.risk.distanceToLiquidation, state: at("27").after.assessment.state },
      "Clear warning $171": { distance: at("171").after.risk.distanceToLiquidation, state: at("171").after.assessment.state },
    };
    for (const c of cases) {
      const f = figures[c.case];
      expect(f && Format.riskPercent(f.distance), c.case).toBe(c.figure);
      expect(f?.state, c.case).toBe(c.state);
    }
  });
});

// ---------- cash ledger, history results, chart scale, context panel ----------

describe("cash ledger", () => {
  for (const c of vectors.cashLedger) {
    it(c.id, () => {
      const raw = c as { kind: string; inputs?: Record<string, string | number>; expected: Record<string, string> };
      const e = raw.expected;
      const i = raw.inputs ?? {};
      const before = d(e.availableBefore ?? "0");
      let moved: Decimal;
      let note: string | undefined;
      switch (raw.kind) {
        case "walk": {
          const ticket: OrderTicket = { market: testMarket("SOL-USD", "187.01", 25), direction: "long", kind: { type: "market" }, amountMode: "margin", leverage: 5, autoClose: {} };
          let account: DemoAccount = { available: d(e.start), positions: [], orders: [] };
          account = openPosition(account, orderPreview(ticket, d("70"), rules), "walk-1");
          expect(account.available.toFixed(2)).toBe(e.afterOpen);
          const closed = closePosition(account, "walk-1", d("1"), d("187.01"), rules);
          expect(closed?.account.available.toFixed(2)).toBe(e.afterClose);
          expect(closed?.ending?.result.toFixed(2)).toBe(e.result);
          return;
        }
        case "open": {
          const ticket: OrderTicket = { market: testMarket(String(i.marketSymbol), String(i.entryPrice), 80), direction: direction(i.direction), kind: { type: "market" }, amountMode: "margin", leverage: Number(i.leverage), autoClose: {} };
          const preview = orderPreview(ticket, d(String(i.margin)), rules);
          ({ amount: moved, note } = openCash(preview.margin, preview.fee));
          // The open alone: a reward is a step of its own after it, checked by the rewards cases.
          const opened = openPosition({ available: before, positions: [], orders: [] }, preview, "x");
          expect(opened.available.minus(rewardFor(opened, "x")?.amount ?? 0).toFixed(2)).toBe(e.availableAfter);
          break;
        }
        case "limitPlaced":
          moved = placeLimit({ available: before, positions: [], orders: [] }, limitPreview(String(i.margin)), "o").available.minus(before);
          note = "Reserved";
          break;
        case "limitFilled": {
          const placed = placeLimit({ available: d("1950.14"), positions: [], orders: [] }, limitPreview(String(i.margin)), "o");
          moved = applyMarks(placed, new Map([["SOL-USD", d("179.90")]]), rules, () => "filled").account.available.minus(placed.available);
          note = "Fee at fill";
          break;
        }
        case "limitCancelled": {
          const placed = placeLimit({ available: d("1950.14"), positions: [], orders: [] }, limitPreview(String(i.margin)), "o");
          moved = cancelLimit(placed, "o").available.minus(placed.available);
          note = "To available";
          break;
        }
        case "close": {
          if (i.positionId === "seeded-xrp") {
            const position: Position = { id: "xrp", marketSymbol: "XRP-USD", direction: "long", leverage: 10, margin: d("100"), size: d("1000"), entryPrice: d(String(i.entryPrice)), autoClose: {} };
            const estimate = closeEstimate(snapshot(position, d(String(i.exitPrice)), rules), d("1"), rules);
            ({ returned: moved, note } = closeCash(position, estimate, rules));
          } else {
            const position = definedPosition(String(i.positionId));
            const closed = closePosition({ available: before, positions: [position], orders: [] }, position.id, d(String(i.share)), d(String(i.markPrice)), rules);
            if (!closed) throw new Error("not closed");
            moved = closed.returned;
            note = closeCash(position, closed.estimate, rules).note;
          }
          break;
        }
        case "takeProfit":
        case "stopLoss": {
          const position = definedPosition(String(i.positionId));
          const mark = raw.kind === "takeProfit" ? "200.70" : "173.20";
          const ending = applyMarks({ available: d("0"), positions: [position], orders: [] }, new Map([["SOL-USD", d(mark)]]), rules, () => "x").events.endings[0];
          if (!ending) throw new Error("no ending");
          moved = ending.returned;
          note = closeCash(position, closeEstimate(snapshot(position, d(String(i.price)), rules), d("1"), rules), rules).note;
          break;
        }
        case "liquidated":
          moved = d("0");
          note = `Margin ${dollars(definedPosition(String(i.positionId)).margin)} lost`;
          break;
        case "addMargin": {
          const account: DemoAccount = { available: before, positions: [definedPosition(String(i.positionId))], orders: [] };
          moved = addMarginTo(account, String(i.positionId), d(String(i.amount))).available.minus(before);
          note = "To position";
          break;
        }
        case "funding":
          moved = d("1500").times(d("-0.000041")).toDecimalPlaces(2);
          note = "On $1,500.00";
          break;
        case "reward":
          ({ amount: moved, note } = rewardRow(d(String(i.amount))));
          break;
        case "send":
          moved = debit({ available: before, positions: [], orders: [] }, d(String(i.amount)).plus(d(String(i.fee)))).available.minus(before);
          note = `Incl. ${dollars(d(String(i.fee)))} fee`;
          break;
        default:
          moved = credit({ available: before, positions: [], orders: [] }, d(String(i.amount))).available.minus(before);
          note = "To available";
      }
      expect(moved.toFixed(2)).toBe(e.amount);
      expect(moved.isZero() ? dollars(moved) : Format.signedDollars(moved)).toBe(e.display);
      expect(note).toBe(e.note);
      expect(before.plus(moved).toFixed(2)).toBe(e.availableAfter);
    });
  }
});

/** A step of a `rewards` case, as the file writes it. */
interface RewardStep {
  readonly op: string;
  readonly expected: {
    readonly available: string;
    readonly availableDisplay: string;
    readonly reserved: string;
    readonly held: string;
    readonly positions: number;
    readonly orders: number;
    readonly rewards: ReadonlyArray<{ readonly marketSymbol: string; readonly amount: string }>;
    readonly paid: readonly string[];
    readonly cashMoves: ReadonlyArray<{ readonly title: string; readonly amount: string; readonly display: string; readonly note: string }>;
  };
  readonly positionId?: string;
  readonly orderId?: string;
  readonly pendingId?: string;
  readonly outcome?: string;
  readonly share?: string;
  readonly markPrice?: string;
  readonly marks?: Readonly<Record<string, string>>;
  readonly newPositionIds?: readonly string[];
  readonly request?: RewardOrder;
}
interface RewardOrder {
  readonly marketSymbol?: string;
  readonly direction?: string;
  readonly margin?: string;
  readonly leverage?: number;
  readonly entryPrice?: string;
  readonly limitPrice?: string;
}

describe("rewards", () => {
  const preview = (raw: RewardOrder) =>
    orderPreview(
      {
        market: testMarket(String(raw.marketSymbol), String(raw.limitPrice ?? raw.entryPrice)),
        direction: direction(raw.direction),
        kind: raw.limitPrice ? { type: "limit", price: d(raw.limitPrice) } : { type: "market" },
        amountMode: "margin",
        leverage: Number(raw.leverage),
        autoClose: {},
      },
      d(raw.margin),
      rules,
    );

  it(`${vectors.rewards.cards.id}: the four cards, unpaid and paid`, () => {
    const paid = { rewards: REWARDS.map((r) => ({ ...r, positionId: "x" })) };
    const actual = REWARDS.map((reward, i) => ({
      marketSymbol: reward.marketSymbol,
      amount: reward.amount.toFixed(2),
      cardAmount: rewardCards({})[i]?.amount,
      unpaid: rewardCards({})[i]?.label,
      paid: rewardCards(paid)[i]?.label,
    }));
    expect(actual).toEqual(vectors.rewards.cards.expected);
    expect(rewardCards(paid).map((c) => c.amount)).toEqual(rewardCards({}).map((c) => c.amount));
  });

  // The limits whose fee does not fit run on the same steps: a mark can fill some, cancel others, or both.
  for (const c of [...vectors.rewards.cases, ...vectors.limitFee]) {
    it(c.id, () => {
      const start: DemoAccount = { available: d(c.start.available), positions: c.start.positionIds.map((id) => definedPosition(id)), orders: [] };
      expect(c.start.paid).toEqual([]);
      let account = start;
      for (const [index, step] of (c.steps as readonly (RewardStep & RewardOrder)[]).entries()) {
        const label = `step ${index} ${step.op}`;
        const before = account;
        // The rows this step writes, in the order it writes them; a reward goes right after the open that earned it.
        const rows: CashRow[] = [];
        let limits: { readonly filled: string[]; readonly cancelled: string[]; readonly banners: string[] } | undefined;
        const opened = (row: CashRow, id: string) => {
          rows.push(row);
          const payment = rewardFor(account, id);
          if (payment) rows.push(rewardRow(payment.amount));
        };
        switch (step.op) {
          case "open": {
            const order = preview(step);
            account = openPosition(account, order, String(step.positionId));
            opened(openedRow(order), String(step.positionId));
            break;
          }
          case "placeLimit": {
            const order = preview(step);
            account = placeLimit(account, order, String(step.orderId));
            rows.push(limitPlacedRow(order));
            break;
          }
          case "marks": {
            const ids = [...(step.newPositionIds ?? [])];
            const marks = new Map(Object.entries(step.marks ?? {}).map(([k, v]) => [k, d(v)] as const));
            const result = applyMarks(account, marks, rules, () => ids.shift() ?? "unexpected");
            account = result.account;
            for (const { order, positionId } of result.events.limits) {
              if (positionId) opened(limitFilledRow(order.preview), positionId);
              else rows.push(limitCancelledRow(order.preview));
            }
            if ("banners" in step.expected) {
              limits = {
                filled: result.events.filled.map(({ order }) => order.id),
                cancelled: result.events.cancelled.map((order) => order.id),
                banners: result.events.limits.map(({ order, positionId }) => (positionId ? limitFilledText(order.preview) : limitFeeUnpaidText(order.preview))),
              };
            }
            expect(ids, label).toEqual([]);
            break;
          }
          case "hold":
            account = holdPending(account, { kind: "open", preview: preview(step.request ?? {}) }, String(step.pendingId), 0);
            break;
          case "resolve": {
            const id = String(step.pendingId);
            if (step.outcome === "stillChecking") {
              account = markStillChecking(account, id);
              break;
            }
            const outcome = step.outcome === "filled" ? "filled" : step.outcome === "rejected" ? "rejected" : "notSent";
            expect(outcome, label).toBe(step.outcome);
            const result = resolvePending(account, id, outcome, rules, step.positionId);
            if (!result) throw new Error("nothing pending");
            account = result.account;
            if (outcome === "filled" && result.pending.kind === "open") opened(openedRow(result.pending.preview), String(step.positionId));
            break;
          }
          case "close": {
            const closed = closePosition(account, String(step.positionId), d(step.share), d(step.markPrice), rules);
            const position = account.positions.find((p) => p.id === step.positionId);
            if (!closed || !position) throw new Error("not closed");
            account = closed.account;
            rows.push(closedRow(closed.estimate.share, closeCash(position, closed.estimate, rules)));
            break;
          }
          default:
            throw new Error(`Unknown step ${step.op}`);
        }
        const moves = rows.toReversed().map((row) => ({ title: row.title, amount: row.amount.toFixed(2), display: signedDollars(row.amount), note: row.note }));
        expect(
          {
            available: account.available.toFixed(2),
            availableDisplay: dollars(account.available),
            reserved: reservedForOrders(account).toFixed(2),
            held: heldWhileChecking(account).toFixed(2),
            positions: account.positions.length,
            orders: account.orders.length,
            rewards: (account.rewards ?? []).slice(before.rewards?.length ?? 0).map((r) => ({ marketSymbol: r.marketSymbol, amount: r.amount.toFixed(2) })),
            paid: (account.rewards ?? []).map((r) => r.marketSymbol),
            cashMoves: moves,
            ...limits,
          },
          label,
        ).toEqual(step.expected);
        // The rows add up to the change in available, apart from what a pending write holds or releases.
        const heldChange = heldWhileChecking(account).minus(heldWhileChecking(before));
        const moved = rows.reduce((sum, row) => sum.plus(row.amount), d("0"));
        expect(account.available.minus(before.available).plus(heldChange).toFixed(2), label).toBe(moved.toFixed(2));
      }
    });
  }
});

describe("history results", () => {
  for (const c of vectors.historyResult) {
    it(c.id, () => {
      if (c.historyId) {
        const row = seededHistory(0).find((h) => h.id === c.historyId);
        expect(row?.value).toBe(c.expected.display);
        if (c.historyId === "h-xrp") expect(row?.cash?.value).toBe(`+$${c.expected.returned}`);
        return;
      }
      const sol = definedPosition("demo-sol-long");
      const closed = closePosition({ available: d("1950.14"), positions: [sol], orders: [] }, sol.id, d("1"), d("187.01"), rules);
      if (!closed) throw new Error("not closed");
      expect(closed.ending?.result.toFixed(2)).toBe(c.expected.result);
      expect(closed.returned.toFixed(2)).toBe(c.expected.returned);
      const cash = closeCash(sol, closed.estimate, rules);
      expect([cash.gross.toFixed(2), cash.openFee.toFixed(2), cash.fee.toFixed(2)]).toEqual([c.expected.gross, c.expected.openFee, c.expected.closeFee]);
    });
  }
});

describe("auto close by hand", () => {
  const { ranges, drags } = vectors.autoCloseDrag;
  const basisFor = (c: { readonly positionId: string; readonly markPrice: string }): AutoCloseBasis => {
    const position = definedPosition(c.positionId);
    const now = snapshot(position, d(c.markPrice), rules);
    return {
      direction: position.direction,
      referencePrice: now.markPrice,
      leverage: position.leverage,
      liquidationPrice: now.liquidationPrice,
      size: position.size,
      entryPrice: position.entryPrice,
      margin: position.margin,
    };
  };
  const sideOf = (side: string): AutoCloseSide => (side === "takeProfit" ? "takeProfit" : "stopLoss");
  const atStep = (step: number, basis: AutoCloseBasis) => {
    const at = priceAtStep(step, basis);
    const result = TradingMath.unrealisedPnLForSize(basis.direction, basis.size ?? d("0"), basis.entryPrice ?? basis.referencePrice, at);
    expect(resultAt(at, basis)).toBe(`${signedDollars(result)} before fees`);
    return { return: RETURN_STEP.times(step).toFixed(2), price: { value: at8(at), display: Format.price(at) }, result: { value: at8(result), display: signedDollars(result) } };
  };

  for (const c of ranges) {
    it(c.id, () => {
      const basis = basisFor(c);
      const side = sideOf(c.side);
      const range = dragRange(side, basis);
      expect(RETURN_STEP.times(topStep(basis)).toFixed(2)).toBe(c.expected.topOfScale);
      expect({
        lowest: range ? atStep(range.low, basis) : null,
        highest: range ? atStep(range.high, basis) : null,
        waitsAt: range ? atStep(restStep(side, range), basis) : null,
        reason: range ? null : NO_STOP_FITS,
      }).toEqual({ lowest: c.expected.lowest, highest: c.expected.highest, waitsAt: c.expected.waitsAt, reason: c.expected.reason });
    });
  }

  for (const c of drags) {
    it(c.id, () => {
      const basis = basisFor(c);
      const side = sideOf(c.side);
      const range = dragRange(side, basis);
      if (!range) throw new Error("no step fits");
      const stop = dragTo(side, Number(c.askedReturn), basis, range);
      expect({ ...atStep(stop.step, basis), against: stop.against ?? null, reason: stop.reason ?? null }).toEqual(c.expected);
    });
  }
});

describe("close result", () => {
  for (const c of vectors.closeResult) {
    it(c.id, () => {
      const sol = definedPosition(c.inputs.positionId);
      const estimate = closeEstimate(snapshot(sol, d(c.inputs.markPrice), rules), d(c.inputs.share), rules);
      expect(estimate.resultAfterFees.toFixed(2)).toBe(c.expected.result);
      expect(signedDollars(estimate.resultAfterFees)).toBe(c.expected.display);
      expect(estimate.feesInResult.toFixed(2)).toBe(c.expected.fees);
      expect(closeButton(estimate.share)).toBe(c.expected.button);
      expect(`Fees, open and close ${dollars(estimate.feesInResult)}`).toBe(c.expected.feesRow);
      const closed = closePosition({ available: d("1950.14"), positions: [sol], orders: [] }, sol.id, d(c.inputs.share), d(c.inputs.markPrice), rules);
      if (!closed) throw new Error("not closed");
      const cash = closeCash(sol, closed.estimate, rules);
      expect([cash.gross.toFixed(2), cash.fee.toFixed(2), cash.openFee.toFixed(2), cash.result.toFixed(2)]).toEqual([c.expected.gross, c.expected.closeFee, c.expected.openFeeShare, c.expected.result]);
      expect(closed.returned.toFixed(2)).toBe(c.expected.returned);
      if (closed.ending) expect(closed.ending.result.toFixed(2)).toBe(c.expected.result);
    });
  }
});

describe("chart scale", () => {
  for (const c of vectors.chartScale) {
    it(c.id, () => {
      const scale = chartScale(d(c.dataLow), d(c.dataHigh), d(c.entry), d(c.liquidation), d(c.mark), direction(c.direction));
      expectScaled(scale.low, c.expected.domainLow.value, 8, "low");
      expectScaled(scale.high, c.expected.domainHigh.value, 8, "high");
      expect(Format.price(scale.low)).toBe(c.expected.domainLow.display);
      expect(scale.gridlines.map((x) => Format.price(x))).toEqual(c.expected.gridlines);
      expect(scale.liquidationInside).toBe(c.expected.liquidationInside);
      expect(scale.edgeLabel ?? null).toBe(c.expected.edgeLabel);
    });
  }
});

describe("context panel", () => {
  for (const c of vectors.contextPanel) {
    it(c.id, () => {
      const marks = c.marks as Record<string, string>;
      const snapshots = c.positionIds.map((id) => {
        const p = definedPosition(id);
        return snapshot(p, d(marks[p.marketSymbol] ?? SEEDED_MARKS[p.marketSymbol] ?? "0"), rules);
      });
      const reading = contextReading(snapshots);
      const e = c.expected as Record<string, unknown>;
      if (reading.positionId === undefined) {
        expect(reading.empty).toBe(e.empty);
        return;
      }
      expect({ positionId: reading.positionId, title: reading.title, figure: reading.figure, state: reading.state, label: reading.label ?? null, style: reading.style }).toEqual(e);
    });
  }
});

describe("top movers", () => {
  for (const c of vectors.topMovers) {
    it(c.id, () => {
      const picked = topMovers(c.markets, c.recent, (m) => m.ticker, (m) => (m.change === null ? undefined : d(m.change)));
      expect(picked.map((m) => m.ticker)).toEqual(c.expected);
    });
  }
});

/** A listed market as a vector states it: its mark and its margin tiers. */
const listed = new Map(savedMarkets().map((m) => [m.symbol, m]));
function marketAt(symbol: string, mark: string, tiers: readonly { readonly lowerBound: string; readonly maxLeverage: number }[]): LiveMarket {
  const market = listed.get(symbol);
  if (!market) throw new Error(`No market ${symbol}`);
  const own = tiers.map((tier) => ({ lowerBound: d(tier.lowerBound), maxLeverage: tier.maxLeverage }));
  return { ...market, price: d(mark), maxLeverage: own[0]?.maxLeverage ?? 0, tiers: own, rules: liveRules(own) };
}
/** The three markets of the opening account at these marks, on the tiers of the saved answer. */
function openingMarkets(marks: Record<string, string>, limits: Record<string, number> = {}) {
  return (symbol: string): LiveMarket | undefined => {
    const mark = marks[symbol];
    const market = listed.get(symbol);
    return mark === undefined || !market ? undefined : { ...market, price: d(mark), maxLeverage: limits[symbol] ?? market.maxLeverage };
  };
}

describe("the opening account on live prices", () => {
  const seed = vectors.liveSeed;
  const marks: Record<string, string> = seed.account.marks;

  for (const c of seed.positions) {
    it(c.id, () => {
      const market = marketAt(c.marketSymbol, c.markPrice, c.tiers);
      expect(market.maxLeverage).toBe(c.maxLeverage);
      const position = Seed.seededPositions((symbol) => (symbol === c.marketSymbol ? market : openingMarkets(marks)(symbol)))?.find((p) => p.id === c.positionId);
      if (!position) throw new Error("not placed");
      expect({ direction: position.direction, leverage: position.leverage, margin: position.margin.toFixed(2), size: position.size.toFixed(2) }).toEqual({
        direction: c.direction,
        leverage: c.leverage,
        margin: c.margin,
        size: c.size,
      });
      const s = snapshot(position, market.price, market.rules);
      const { entryPrice, autoClose, largestLoss, state: name, reason, ...readings } = c.expected;
      expect(position.entryPrice.equals(d(entryPrice.value))).toBe(true);
      expect(Format.price(position.entryPrice)).toBe(entryPrice.display);
      expect({
        liquidationPrice: { value: at8(s.liquidationPrice), display: Format.liquidationPrice(s.liquidationPrice, position.direction) },
        distanceToLiquidation: { value: at8(s.risk.distanceToLiquidation), display: Format.riskPercent(s.risk.distanceToLiquidation) },
        bufferLeft: { value: at8(s.risk.bufferLeft), display: Format.bufferPercent(s.risk.bufferLeft) },
        unrealisedPnL: { value: at8(s.unrealisedPnL), display: signedDollars(s.unrealisedPnL) },
        returnOnMargin: { value: at8(s.returnOnMargin), display: Format.signedPercent(s.returnOnMargin) },
      }).toEqual(readings);
      expect(at8(s.largestLoss)).toBe(largestLoss);
      expect([s.assessment.state, s.assessment.reason ?? null]).toEqual([name, reason]);
      const { takeProfit, stopLoss }: { takeProfit?: string; stopLoss?: string } = autoClose;
      expect([position.autoClose.takeProfit?.toFixed(2), position.autoClose.stopLoss?.toFixed(2)]).toEqual([takeProfit, stopLoss]);
    });
  }

  const opened = (at: Record<string, string>) => {
    const market = openingMarkets(at);
    const account = Seed.seededAccount(market);
    if (!account) throw new Error("not placed");
    const snapshots = account.positions.flatMap((position) => {
      const m = market(position.marketSymbol);
      return m ? [snapshot(position, m.price, m.rules)] : [];
    });
    return { account, snapshots, summary: accountSummary(account.available, snapshots) };
  };

  it(seed.account.id, () => {
    const { account, summary } = opened(marks);
    expect({
      available: summary.available.toFixed(2),
      marginInPositions: summary.marginInPositions.toFixed(2),
      unrealisedPnL: summary.unrealisedPnL.toFixed(2),
      unrealisedDisplay: signedDollars(summary.unrealisedPnL),
      equity: summary.equity.toFixed(2),
      equityDisplay: dollars(summary.equity),
      orders: account.orders.length,
    }).toEqual(seed.account.expected);
  });

  for (const c of seed.placed) {
    it(c.id, () => {
      const { snapshots, summary } = opened(c.marks);
      expect(snapshots).toHaveLength(c.expected.positions.length);
      c.expected.positions.forEach(({ entryPrice, ...e }, i) => {
        const s = snapshots[i];
        if (!s) throw new Error("not placed");
        expect(s.position.entryPrice.equals(d(entryPrice)), e.positionId).toBe(true);
        expect({
          positionId: s.position.id,
          liquidationDisplay: Format.liquidationPrice(s.liquidationPrice, s.position.direction),
          distanceDisplay: Format.riskPercent(s.risk.distanceToLiquidation),
          state: s.assessment.state,
          pnlDisplay: signedDollars(s.unrealisedPnL),
        }).toEqual(e);
      });
      expect(summary.equity.toFixed(2)).toBe(c.expected.equity);
    });
  }

  for (const c of seed.cannotStart) {
    it(c.id, () => {
      const market = openingMarkets(c.marks as Record<string, string>, c.maxLeverage as Record<string, number>);
      expect(Seed.seededPositions(market) ?? null).toBe(c.expected.positions);
      expect(Seed.seededAccount(market)).toBeUndefined();
    });
  }

  for (const c of seed.history) {
    it(c.id, () => {
      const row = seededHistory(0, { ...rules, feeRate: d(c.feeRate) }).find((entry) => entry.id === c.historyId);
      const { wallet, ...shown } = c.expected;
      expect({ title: row?.title, detail: row?.detail, value: row?.value, note: row?.note }).toEqual(shown);
      expect(row?.cash ? { display: row.cash.value, note: row.cash.note } : null).toEqual(wallet && { display: wallet.display, note: wallet.note });
      // The amount and its display are one figure: the core keeps the display.
      if (wallet) expect(signedDollars(d(wallet.amount))).toBe(wallet.display);
    });
  }
});

describe("states on the venue's limits", () => {
  for (const c of vectors.venueStates.fresh) {
    it(c.id, () => {
      const market = marketAt(c.marketSymbol, c.markPrice, c.tiers);
      const previews = Array.from({ length: c.maxLeverage }, (_, i) =>
        orderPreview(
          { market: { ...market, change24h: d("0") }, direction: direction(c.direction), kind: { type: "market" }, amountMode: "margin", leverage: i + 1, autoClose: {} },
          d(c.margin),
          market.rules,
        ),
      );
      const states = previews.map((p) => p.assessment.state);
      const distances = previews.map((p) => Format.riskPercent(p.distanceToLiquidation));
      const from = (name: RiskState) => (states.includes(name) ? states.indexOf(name) + 1 : null);
      expect({
        at5X: distances[4] ?? null,
        atMaximum: distances.at(-1),
        cautionFrom: from("caution"),
        dangerFrom: from("danger"),
        states,
        distances,
      }).toEqual(c.expected);
    });
  }

  for (const c of vectors.venueStates.addMargin) {
    it(c.id, () => {
      const market = marketAt(c.marketSymbol, c.markPrice, c.tiers);
      const position: Position = {
        id: c.positionId,
        marketSymbol: c.marketSymbol,
        direction: direction(c.direction),
        leverage: d(c.size).dividedBy(c.margin).toNumber(),
        margin: d(c.margin),
        size: d(c.size),
        entryPrice: d(c.entryPrice),
        autoClose: {},
      };
      const { now, leaveDanger, reachSafe, order } = c.expected;
      const chips = addMarginChips(position, market.price, market.rules);
      expect(addMarginChipOrder(chips).map((chip) => chip.label)).toEqual(order);
      expect([chips.leaveDanger?.toNumber(), chips.reachSafe?.toNumber()]).toEqual([leaveDanger.amount, reachSafe.amount]);
      for (const step of [now, leaveDanger, reachSafe]) {
        const s = snapshot({ ...position, margin: position.margin.plus(step.amount) }, market.price, market.rules);
        expect({
          amount: step.amount,
          margin: s.position.margin.toFixed(2),
          effectiveLeverage: Format.effectiveLeverage(s.effectiveLeverage),
          liquidationPrice: { value: at8(s.liquidationPrice), display: Format.liquidationPrice(s.liquidationPrice, position.direction) },
          distanceToLiquidation: { value: at8(s.risk.distanceToLiquidation), display: Format.riskPercent(s.risk.distanceToLiquidation) },
          bufferLeft: { value: at8(s.risk.bufferLeft), display: Format.bufferPercent(s.risk.bufferLeft) },
          state: s.assessment.state,
          reason: s.assessment.reason ?? null,
        }).toEqual(step);
      }
    });
  }
});

describe("coverage", () => {
  it("every vector in the file has a test, and the count matches", () => {
    const ids = vectorIds(vectors);
    expect(ids.length).toBe(vectors.count);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.filter((id) => !exercised.has(id))).toEqual([]);
  });
});
