import { describe, expect, it } from "vitest";
import { exact, ZERO, whole } from "./decimal";
import { dollars, liquidationPrice, price, riskPercent, signedDollars } from "./format";
import { seededHistory } from "./history";
import { cents } from "./decimal";
import type { LiveMarket } from "./live/markets";
import { COIN_TICKERS } from "./coinIcons";
import { SAVED_AT, SAVED_DAY, savedMarkets } from "./live/savedSnapshot";
import { accountSummary, addMarginChips, snapshot } from "./position";
import { DOGE_OPENING_DISTANCE, seededAccount, seededPositions } from "./seed";
import { orderPreview } from "./ticket";
import type { Direction } from "./types";
import { leverageChips } from "./leverage";
import { liveRememberedLeverage } from "./live/markets";

const markets = new Map(savedMarkets().map((m) => [m.symbol, m]));
const priced = (prices: Readonly<Record<string, string>>) => (symbol: string): LiveMarket | undefined => {
  const market = markets.get(symbol);
  const value = prices[symbol];
  return market && (value === undefined ? market : { ...market, price: exact(value) });
};
const checked = priced({ "SOL-USD": "57.421", "ETH-USD": "1472.9", "DOGE-USD": "0.047546" });
const valued = (market: (symbol: string) => LiveMarket | undefined) =>
  (seededPositions(market) ?? []).map((position) => {
    const m = market(position.marketSymbol)!;
    return snapshot(position, m.price, m.rules);
  });

describe("the saved answer", () => {
  it("holds the demo's 22 markets with the venue's own limits", () => {
    expect([...markets.values()].map((m) => m.baseAsset)).toEqual([...COIN_TICKERS]);
    expect(Object.fromEntries([...markets.values()].map((m) => [m.baseAsset, m.maxLeverage]))).toEqual({
      BTC: 40, ETH: 25, SOL: 20, XRP: 20, LTC: 10, UNI: 10, ADA: 10, TRX: 10, DOGE: 10, JUP: 10, DOT: 10, BNB: 10,
      LINK: 10, ARB: 10, SUI: 10, AVAX: 10, NEAR: 10, PENGU: 5, RENDER: 5, LDO: 5, TIA: 5, SUSHI: 3,
    });
    expect(SAVED_AT.slice(0, 10)).toBe("2026-12-22");
    expect(SAVED_DAY).toBe("22 December 2026");
  });

  it("reads open interest in coins times the mark, and funding as a fraction per hour", () => {
    const sol = markets.get("SOL-USD")!;
    expect(sol.stats.openInterest?.toDecimalPlaces(0).toString()).toBe("274619528");
    expect(sol.stats.fundingRatePerHour?.toString()).toBe("0.0000125");
  });
});

describe("the example positions, placed around the price of the moment", () => {
  it("gives the checked figures", () => {
    const [sol, eth, doge] = valued(checked);
    expect([sol, eth, doge].map((s) => price(s!.position.entryPrice))).toEqual(["$56.00", "$1,493.23", "$0.048004"]);
    expect([sol, eth, doge].map((s) => liquidationPrice(s!.liquidationPrice, s!.position.direction))).toEqual(["$45.95", "$1,610.34", "$0.045478"]);
    expect([sol, eth, doge].map((s) => riskPercent(s!.risk.distanceToLiquidation))).toEqual(["19.9%", "9.3%", "4.3%"]);
    expect([sol, eth, doge].map((s) => s!.assessment.state)).toEqual(["safe", "safe", "caution"]);
    expect([sol, eth, doge].map((s) => signedDollars(s!.unrealisedPnL))).toEqual(["+$8.88", "+$20.42", "−$19.08"]);
    expect(price(sol!.position.autoClose.takeProfit!)).toBe("$61.60");
    expect(price(sol!.position.autoClose.stopLoss!)).toBe("$53.20");
    const account = seededAccount(checked)!;
    expect(dollars(accountSummary(account.available, valued(checked)).equity)).toBe("$2,380.36");
  });

  it("opens DOGE at 4.3% in Caution at any price it has up to $0.99, and SOL and ETH in Safe with a gain", () => {
    for (const factor of ["0.0137", "0.21", "0.5", "0.98", "1", "1.3", "2.08", "4.61", "9.7", "18"]) {
      const market = (symbol: string) => {
        const m = markets.get(symbol);
        return m && { ...m, price: m.price.times(exact(factor)) };
      };
      const [sol, eth, doge] = valued(market);
      expect(riskPercent(doge!.risk.distanceToLiquidation), factor).toBe("4.3%");
      expect(doge!.assessment.state).toBe("caution");
      expect([sol!.assessment.state, eth!.assessment.state]).toEqual(["safe", "safe"]);
      expect(sol!.unrealisedPnL.greaterThan(0) && eth!.unrealisedPnL.greaterThan(0)).toBe(true);
    }
    expect(DOGE_OPENING_DISTANCE.toString()).toBe("0.0435");
  });

  it("opens a visit with nothing at risk: DOGE far from liquidation, at a small loss, at any price", () => {
    for (const factor of ["0.0137", "0.21", "0.5", "0.98", "1", "1.3", "2.08", "4.61", "9.7", "18"]) {
      const market = (symbol: string) => {
        const m = markets.get(symbol);
        return m && { ...m, price: m.price.times(exact(factor)) };
      };
      const rows = seededAccount(market, "calm")!.positions.map((position) => snapshot(position, market(position.marketSymbol)!.price, market(position.marketSymbol)!.rules));
      expect(rows.map((s) => s.assessment.state), factor).toEqual(["safe", "safe", "safe"]);
      const doge = rows[2]!;
      expect(doge.risk.distanceToLiquidation.greaterThan(exact("0.13"))).toBe(true);
      expect(doge.unrealisedPnL.lessThan(0) && doge.unrealisedPnL.greaterThan(exact("-35"))).toBe(true);
    }
  });

  it("adds up: equity is available, margins and results, to the cent", () => {
    const rows = valued(checked);
    const total = rows.reduce((sum, s) => sum.plus(s.position.margin).plus(cents(s.unrealisedPnL)), exact("1950.14"));
    expect(accountSummary(exact("1950.14"), rows).equity.equals(total)).toBe(true);
  });

  it("does not start without its three markets, or below their leverage", () => {
    expect(seededPositions((symbol) => (symbol === "DOGE-USD" ? undefined : checked(symbol)))).toBeUndefined();
    expect(seededAccount((symbol) => (symbol === "ETH-USD" ? { ...checked(symbol)!, maxLeverage: 9 } : checked(symbol)))).toBeUndefined();
  });
});

describe("the account's past at the fee in force", () => {
  const wallet = (rules?: LiveMarket["rules"]) => seededHistory(0, rules).map((r) => [r.id, r.cash?.title, r.cash?.value, r.cash?.note]);

  it("is what it was on the fixed table", () => {
    expect(wallet()).toEqual([
      ["h-sol", "Opened SOL long", "−$70.18", "Incl. $0.18 fee"],
      ["h-eth", "Opened ETH short", "−$150.75", "Incl. $0.75 fee"],
      ["h-xrp", "Margin and result back", "+$134.77", "After $0.52 fee"],
      ["h-trx", undefined, undefined, undefined],
      ["h-funding", "Funding", "−$0.06", "On $1,500.00"],
      ["h-funds", "Add funds", "+$500.00", "To available"],
    ]);
  });

  it("follows the venue's 0.045% on real rules", () => {
    const rules = markets.get("SOL-USD")!.rules;
    expect(wallet(rules)).toEqual([
      ["h-sol", "Opened SOL long", "−$70.16", "Incl. $0.16 fee"],
      ["h-eth", "Opened ETH short", "−$150.68", "Incl. $0.68 fee"],
      ["h-xrp", "Margin and result back", "+$134.82", "After $0.47 fee"],
      ["h-trx", undefined, undefined, undefined],
      ["h-funding", "Funding", "−$0.06", "On $1,500.00"],
      ["h-funds", "Add funds", "+$500.00", "To available"],
    ]);
    const rows = seededHistory(0, rules);
    expect(rows.find((r) => r.id === "h-xrp")?.value).toBe("+$34.37");
    expect(rows.find((r) => r.id === "h-trx")?.value).toBe("−$5.61");
    expect(rows.find((r) => r.id === "h-sol")).toMatchObject({ title: "Opened long", detail: "SOL-USD 5X", value: "$350.00", note: "Margin $70.00" });
  });
});

describe("the states a new position opens in, on the venue's limits", () => {
  const at = (symbol: string, direction: Direction, leverage: number) => {
    const market = markets.get(symbol)!;
    return orderPreview({ market: { ...market, change24h: ZERO }, direction, leverage, kind: { type: "market" }, amountMode: "margin", autoClose: {} }, whole(100), market.rules);
  };
  const firstIn = (symbol: string, direction: Direction, state: string) => {
    const { maxLeverage } = markets.get(symbol)!;
    for (let x = 1; x <= maxLeverage; x += 1) if (at(symbol, direction, x).assessment.state === state) return x;
    return undefined;
  };

  it("matches the table", () => {
    const row = (symbol: string) => [riskPercent(at(symbol, "long", 5).distanceToLiquidation), firstIn(symbol, "long", "caution"), firstIn(symbol, "long", "danger")];
    expect(row("BTC-USD")).toEqual(["18.9%", 17, 32]);
    expect(row("ETH-USD")).toEqual(["18.3%", 15, undefined]);
    expect(row("SOL-USD")).toEqual(["17.9%", 14, undefined]);
    expect(row("LTC-USD")).toEqual(["15.7%", undefined, undefined]);
    expect(row("TIA-USD")).toEqual(["11.1%", undefined, undefined]);
    expect(firstIn("ETH-USD", "short", "danger")).toBe(25);
    expect(firstIn("LTC-USD", "short", "caution")).toBe(10);
  });

  it("gives DOGE's Add margin amounts after a fall", () => {
    const doge = markets.get("DOGE-USD")!;
    const position = seededPositions(checked)![2]!;
    const mark = exact("0.046193");
    const chips = addMarginChips(position, mark, doge.rules);
    expect([chips.leaveDanger?.toString(), chips.reachSafe?.toString()]).toEqual(["18", "73"]);
    expect(riskPercent(snapshot(position, mark, doge.rules).risk.distanceToLiquidation)).toBe("1.5%");
    expect(riskPercent(snapshot({ ...position, margin: position.margin.plus(73) }, mark, doge.rules).risk.distanceToLiquidation)).toBe("5.5%");
  });

  it("offers presets under each maximum, down to 3X", () => {
    expect(leverageChips(3).map((c) => c.label)).toEqual(["Min", "2X", "Max"]);
    expect(leverageChips(40).map((c) => c.leverage)).toEqual([1, 2, 5, 10, 40]);
    expect(liveRememberedLeverage(undefined, markets.get("SUSHI-USD")!)).toBeLessThanOrEqual(3);
    expect(liveRememberedLeverage(40, markets.get("SOL-USD")!)).toBeLessThanOrEqual(20);
  });
});
