import { describe, expect, it } from "vitest";
import { exact } from "../decimal";
import { price, riskPercent } from "../format";
import { snapshot } from "../position";
import type { LiveStart, MarketDataEvent } from "./index";
import {
  DemoMarketData,
  LiveMarketData,
  START_TIMEOUT_MS,
  chartCandleRequests,
  closes,
  createMarketData,
  high24h,
  parseCandles,
  savedMarkets,
  startLive,
} from "./index";
import candles from "./saved/candles-sol-1m-2026-12-22.json";
import saved from "./saved/snapshot-2026-12-22.json";
import { FakeTransport, ManualScheduler, settle } from "./testing";

const T0 = Date.UTC(2026, 11, 22, 14, 29);
const frame = (coin: string, markPx: string, prevDayPx = "50") => JSON.stringify({ channel: "activeAssetCtx", data: { coin, ctx: { markPx, prevDayPx, funding: "0.0000125", openInterest: "10", dayNtlVlm: "5" } } });

function starting(...answers: unknown[]) {
  const scheduler = new ManualScheduler(T0);
  const transport = new FakeTransport();
  transport.answers.push(...answers);
  const data = new LiveMarketData(transport, scheduler);
  const results: LiveStart[] = [];
  const cancel = startLive(data, (result) => results.push(result), scheduler);
  return { scheduler, transport, data, results, cancel };
}
const failed = [{ type: "failed" }];

describe("starting on live prices", () => {
  it("waits for the snapshot and for one price of the socket, then places the account around them", async () => {
    const { scheduler, transport, data, results } = starting(saved.answer);
    await settle();
    expect(results).toEqual([]);
    transport.socket.handlers.onOpen();
    expect(transport.socket.sent).toHaveLength(22);
    transport.socket.handlers.onMessage(JSON.stringify({ channel: "subscriptionResponse", data: {} }));
    expect(results).toEqual([]);
    scheduler.advance(START_TIMEOUT_MS - 1);
    transport.socket.handlers.onMessage(frame("SOL", "57.421"));
    expect(results).toHaveLength(1);
    const [result] = results;
    if (result?.type !== "ready") throw new Error("not ready");
    expect(result.account.positions.map((p) => price(p.entryPrice))).toEqual(["$56.00", "$1,492.01", "$0.048428"]);
    const doge = result.account.positions[2]!;
    const market = data.market("DOGE-USD")!;
    expect(riskPercent(snapshot(doge, market.price, market.rules).risk.distanceToLiquidation)).toBe("13.9%");
    scheduler.advance(START_TIMEOUT_MS);
    expect(results).toHaveLength(1);
    expect(transport.socket.closed).toBe(false);
    data.stop();
  });

  it("fails at once when the request fails or its answer cannot be read", async () => {
    for (const answer of [new Error("offline"), { nonsense: true }, "blocked"]) {
      const { transport, results, scheduler } = starting(answer);
      await settle();
      expect(results).toEqual(failed);
      scheduler.advance(60_000);
      await settle();
      expect(transport.infoRequests).toHaveLength(1);
      expect(transport.sockets).toHaveLength(0);
    }
  });

  it("fails when the network lets the request through and blocks the socket", async () => {
    const closed = starting(saved.answer);
    await settle();
    closed.transport.socket.handlers.onClose();
    expect(closed.results).toEqual(failed);

    const silent = starting(saved.answer);
    await settle();
    silent.transport.socket.handlers.onOpen();
    silent.scheduler.advance(START_TIMEOUT_MS - 1);
    expect(silent.results).toEqual([]);
    silent.scheduler.advance(1);
    expect(silent.results).toEqual(failed);
    expect(silent.transport.socket.closed).toBe(true);
    silent.scheduler.advance(120_000);
    await settle();
    expect(silent.transport.infoRequests).toHaveLength(1);
    expect(silent.transport.sockets).toHaveLength(1);
  });

  it("fails after 6 s when nothing answers, and when an example market is missing", async () => {
    const quiet = starting(new Promise(() => undefined));
    quiet.scheduler.advance(START_TIMEOUT_MS);
    expect(quiet.results).toEqual(failed);
    expect(quiet.transport.signals[0]?.aborted).toBe(true);

    const [meta, contexts] = saved.answer as [{ universe: { name: string }[]; marginTables: unknown }, unknown[]];
    const without = meta.universe.findIndex((a) => a.name === "DOGE");
    const cut = [{ ...meta, universe: meta.universe.filter((_, i) => i !== without) }, contexts.filter((_, i) => i !== without)];
    const missing = starting(cut);
    await settle();
    missing.transport.socket.handlers.onOpen();
    missing.transport.socket.handlers.onMessage(frame("SOL", "57.421"));
    expect(missing.results).toEqual(failed);
  });

  it("gives up without a word when the visit leaves", async () => {
    const { transport, results, cancel } = starting(saved.answer);
    await settle();
    cancel();
    expect(transport.socket.closed).toBe(true);
    expect(results).toEqual([]);
  });

  it("says once that prices are being delivered", async () => {
    const { transport, data } = starting(saved.answer);
    const events: MarketDataEvent[] = [];
    data.subscribe((e) => events.push(e));
    await settle();
    transport.socket.handlers.onOpen();
    transport.socket.handlers.onMessage(frame("SOL", "57.4"));
    transport.socket.handlers.onMessage(frame("SOL", "57.5"));
    expect(events.filter((e) => e.type === "connection" && e.state === "delivering")).toHaveLength(1);
    data.stop();
  });
});

describe("example prices", () => {
  it("walk from the saved answer, on the venue's limits and rules, without a network", () => {
    const scheduler = new ManualScheduler(T0);
    const data = createMarketData({ source: "saved", seed: 7n }, scheduler);
    expect(data).toBeInstanceOf(DemoMarketData);
    expect(data.source).toBe("saved");
    expect(data.markets()).toEqual(savedMarkets());
    expect(data.market("SOL-USD")).toMatchObject({ maxLeverage: 20 });
    expect(data.market("SOL-USD")?.rules.feeRate.toString()).toBe("0.00045");
    data.start();
    scheduler.advance(1_000);
    expect(data.market("SOL-USD")?.price.equals(exact("57.332"))).toBe(false);
    expect(data.market("SOL-USD")?.price.minus("57.332").abs().lessThan("0.1")).toBe(true);
    data.stop();
  });
});

describe("chart candles", () => {
  it("asks for the last hour by the minute and the last day by five", () => {
    expect(chartCandleRequests("SOL", T0)).toEqual({
      hour: { type: "candleSnapshot", req: { coin: "SOL", interval: "1m", startTime: T0 - 3_600_000, endTime: T0 } },
      day: { type: "candleSnapshot", req: { coin: "SOL", interval: "5m", startTime: T0 - 86_400_000, endTime: T0 } },
    });
  });

  it("reads the venue's real candles: each close when its minute ended, the open one now", () => {
    const read = parseCandles(candles);
    const now = 1_797_949_650_000;
    expect(closes(read.toReversed(), now)).toEqual([
      { t: 1_797_949_560_000, p: 57.408 },
      { t: 1_797_949_620_000, p: 57.391 },
      { t: now, p: 57.4 },
    ]);
    expect(high24h(read, now)?.toString()).toBe("57.418");
    expect(closes(read, 1_797_949_500_000 - 1)).toEqual([]);
  });
});
