import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { ZERO, whole } from "../core/decimal";
import { leverageReadings } from "../core/leverage";
import { savedMarkets } from "../core/live/savedSnapshot";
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
