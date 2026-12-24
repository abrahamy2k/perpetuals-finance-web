import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import type { AutoCloseSide, DragRange } from "../core/autoCloseDrag";
import { RETURN_STEP, dragRange, dragTo, priceAtStep } from "../core/autoCloseDrag";
import type { AutoCloseBasis } from "../core/autoCloseForm";
import { resultAt, returnForPrice, returnText } from "../core/autoCloseForm";
import { ZERO, rounded, whole } from "../core/decimal";
import { price } from "../core/format";
import { leverageReadings } from "../core/leverage";
import { savedMarkets } from "../core/live/savedSnapshot";
import { snapshot } from "../core/position";
import { seededPositions } from "../core/seed";
import type { OrderTicket } from "../core/ticket";

/** The case page has its own small copy of the leverage rule, so it loads no part of the demo. Here it is held to the core. */
interface CaseReading {
  readonly distance: string;
  readonly state: string;
  readonly liquidation: string;
  readonly room: number;
  readonly text: string;
}

interface CasePage {
  readonly MARKETS: Readonly<Record<string, { readonly mills: number; readonly max: number }>>;
  readonly reading: (market: string, leverage: number) => CaseReading;
  readonly EXITS: Readonly<Record<AutoCloseSide, DragRange>>;
  readonly exit: (step: number) => { readonly price: string; readonly ret: string; readonly result: string };
  readonly rest: (side: AutoCloseSide, wanted: number) => { readonly step: number; readonly why: string };
}

const page = createRequire(import.meta.url)("../../public/case/case.js") as CasePage;

function savedMarket(name: string) {
  const market = savedMarkets().find((each) => each.baseAsset === name);
  if (!market) throw new Error(`${name} is not in the saved prices`);
  return market;
}

function demoReadings(name: string) {
  const market = savedMarket(name);
  const ticket: OrderTicket = {
    market: { ...market, change24h: market.change24h ?? ZERO },
    direction: "long",
    leverage: 5,
    kind: { type: "market" },
    amountMode: "margin",
    autoClose: {},
  };
  return leverageReadings(ticket, whole(70), market.rules);
}

describe("the leverage ruler of the case page", () => {
  it.each(Object.keys(page.MARKETS))("uses the saved price and the limit of %s", (name) => {
    const market = savedMarket(name);
    expect(page.MARKETS[name]).toEqual({ mills: market.price.times(1000).toNumber(), max: market.maxLeverage });
  });

  it.each(Object.keys(page.MARKETS))("reads what the demo reads at every step of %s", (name) => {
    const demo = demoReadings(name);
    expect(demo).toHaveLength(page.MARKETS[name]?.max ?? 0);
    for (const step of demo) {
      const own = page.reading(name, step.leverage);
      expect([own.distance, own.state]).toEqual([step.distance, step.state]);
      expect(own.room).toBeCloseTo(step.meter, 12);
      // At 1X nothing liquidates. Both say zero, the demo with more decimals.
      if (step.leverage > 1) expect([own.liquidation, own.text]).toEqual([step.liquidation, step.valueText]);
    }
  });

  it.each([
    ["SOL", 5, "17.9%", "safe"],
    ["SOL", 13, "5.3%", "safe"],
    ["SOL", 14, "4.7%", "caution"],
    ["SOL", 20, "2.5%", "caution"],
    ["BTC", 5, "18.9%", "safe"],
    ["BTC", 31, "2.0%", "caution"],
    ["BTC", 32, "1.8%", "danger"],
    ["BTC", 40, "1.2%", "danger"],
  ])("reads %s at %iX as %s, %s, as the page says", (market, leverage, distance, state) => {
    expect(page.reading(market, leverage)).toMatchObject({ distance, state });
  });
});

describe("the exits on the chart of the case page", () => {
  const sol = savedMarket("SOL");
  const position = seededPositions((symbol) => savedMarkets().find((market) => market.symbol === symbol))?.find((each) => each.marketSymbol === sol.symbol);
  if (!position) throw new Error("the example SOL position");
  const now = snapshot(position, sol.price, sol.rules);
  const basis: AutoCloseBasis = {
    direction: position.direction,
    referencePrice: now.markPrice,
    leverage: position.leverage,
    liquidationPrice: now.liquidationPrice,
    size: position.size,
    entryPrice: position.entryPrice,
    margin: position.margin,
  };

  it.each(["takeProfit", "stopLoss"] as const)("lets the %s line go as far as the demo does", (side) => {
    const range = dragRange(side, basis);
    if (!range) throw new Error("no range");
    expect(page.EXITS[side]).toMatchObject(range);
    for (let wanted = -24; wanted <= 24; wanted += 1) {
      const demo = dragTo(side, RETURN_STEP.times(wanted).toNumber(), basis, range);
      expect(page.rest(side, wanted)).toEqual({ step: demo.step, why: demo.reason ?? "" });
    }
  });

  it("reads what the demo reads on every step", () => {
    for (let step = -17; step <= 20; step += 1) {
      const at = priceAtStep(step, basis);
      const own = page.exit(step);
      expect([own.price, own.ret, `${own.result} before fees`]).toEqual([price(at), returnText(rounded(returnForPrice(at, basis), 4)), resultAt(at, basis)]);
    }
  });
});

describe("the script of the case page", () => {
  // A second helper with the name of the first takes its place without an error: the readings stopped changing once.
  it("gives each of its helpers a name of its own", () => {
    const names = [...readFileSync("public/case/case.js", "utf8").matchAll(/^ {2}function (\w+)\(/gm)].map((match) => match[1]);
    expect(names.length).toBeGreaterThan(10);
    expect(names.filter((name, at) => names.indexOf(name) !== at)).toEqual([]);
  });
});
