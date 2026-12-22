import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { exact } from "../decimal";
import { DEMO_RULES } from "../demoData";
import { snapshot } from "../position";
import type { Position } from "../types";
import activeFixture from "./fixtures/active-asset-ctx.json";
import candleFixture from "./fixtures/candle-snapshot.json";
import metaFixture from "./fixtures/meta-and-asset-ctxs.json";
import type { MarketDataEvent } from "./index";
import {
  BACKOFF_CEILING_MS,
  DemoMarketData,
  LIVE_FEE_RATE,
  GAP_CANDLES_TIMEOUT_MS,
  HEALTHY_AFTER_MS,
  LIVENESS_WINDOW_MS,
  LiveMarketData,
  PING_EVERY_MS,
  PING_MESSAGE,
  PRICES_DELAYED,
  STALE_AFTER_MS,
  VenueFormatError,
  checkGap,
  createMarketData,
  dayCandleRequest,
  gainersAndLosers,
  gapCandleRequest,
  high24h,
  listedMarkets,
  liveRememberedLeverage,
  markArrived,
  fresh,
  parseCandles,
  parseMetaAndAssetCtxs,
  parseSocketMessage,
  reconnectDelay,
} from "./index";
import { FakeTransport, ManualScheduler, settle } from "./testing";

const T0 = Date.UTC(2026, 11, 16, 14, 0);
const venueSnapshot = () => parseMetaAndAssetCtxs(metaFixture.response);
const frames = activeFixture.messages.map((message) => JSON.stringify(message));

describe("doc derived fixtures", () => {
  it("say where they come from and match the shared copies", () => {
    for (const [name, fixture] of [
      ["meta-and-asset-ctxs.json", metaFixture],
      ["active-asset-ctx.json", activeFixture],
      ["candle-snapshot.json", candleFixture],
    ] as const) {
      expect(fixture.provenance.kind, name).toBe("doc derived");
      expect(fixture.provenance.note, name).toContain("illustrative, not venue data");
      const shared = fileURLToPath(new URL(`../../../../shared/fixtures/hyperliquid/${name}`, import.meta.url));
      if (existsSync(shared)) expect(JSON.parse(readFileSync(shared, "utf8")), name).toEqual(fixture);
    }
  });
});

describe("venue parsing", () => {
  it("reads metaAndAssetCtxs with one context per asset, tiers and nullable fields", () => {
    const parsed = venueSnapshot();
    expect(parsed.assets.map((a) => a.asset.name)).toEqual(["BTC", "ETH", "SOL", "DOGE", "LOOM", "ARB", "kPENGU", "HYPE"]);
    expect(parsed.assets[4]?.asset.isDelisted).toBe(true);
    expect(parsed.assets[4]?.context?.midPx).toBeUndefined();
    expect(parsed.assets[2]?.context?.markPx.toFixed()).toBe("187.01");
    expect(parsed.marginTables.get(56)?.map((t) => [t.lowerBound.toFixed(), t.maxLeverage])).toEqual([
      ["0", 40],
      ["150000000", 20],
    ]);
  });

  it("refuses shapes the docs do not describe", () => {
    expect(() => parseMetaAndAssetCtxs({})).toThrow(VenueFormatError);
    expect(() => parseMetaAndAssetCtxs([{ universe: [{ name: "BTC", szDecimals: 5, maxLeverage: 40 }] }, []])).toThrow(
      VenueFormatError,
    );
    expect(() => parseMetaAndAssetCtxs([{ universe: [{ name: "BTC", szDecimals: 5, maxLeverage: "40" }] }, [{}]])).toThrow(
      VenueFormatError,
    );
    expect(() => parseCandles([{ t: 1, T: 2, o: "1", h: 2, l: "1", c: "1" }])).toThrow(VenueFormatError);
    expect(() => parseSocketMessage("not json")).toThrow(VenueFormatError);
  });

  it("reads socket frames and drops a context whose mark is not a positive number", () => {
    expect(parseSocketMessage(frames[0] ?? "")).toEqual({ kind: "subscribed", coin: "SOL" });
    const sol = parseSocketMessage(frames[1] ?? "");
    expect(sol.kind === "assetContext" && sol.context?.markPx.toFixed()).toBe("187.34");
    const btc = parseSocketMessage(frames[2] ?? "");
    expect(btc.kind === "assetContext" && btc.context?.midPx).toBeUndefined();
    const broken = parseSocketMessage(frames[3] ?? "");
    expect(broken).toEqual({ kind: "assetContext", coin: "SOL", context: undefined });
    expect(parseSocketMessage(JSON.stringify({ channel: "pong" }))).toEqual({ kind: "pong" });
    expect(parseSocketMessage(JSON.stringify({ channel: "error", data: "Invalid subscription" }))).toEqual({
      kind: "error",
      message: "Invalid subscription",
    });
    expect(parseSocketMessage(JSON.stringify({ channel: "notices" }))).toEqual({ kind: "other", channel: "notices" });
  });

  it("reads candles with numeric times and decimal prices", () => {
    const candles = parseCandles(candleFixture.response);
    expect(candles).toHaveLength(5);
    expect(candles[2]?.low.toFixed()).toBe("186.1");
    expect(candles[0]?.closeTime).toBe((candles[0]?.openTime ?? 0) + 59_999);
  });
});

describe("live markets", () => {
  const markets = listedMarkets(venueSnapshot());

  it("keeps the spec's markets the venue lists, in the spec's order, and hides the rest", () => {
    expect(markets.map((m) => m.symbol)).toEqual(["BTC-USD", "ETH-USD", "SOL-USD", "DOGE-USD", "ARB-USD"]);
    // kPENGU is priced per 1,000 units and is not matched; LOOM is delisted; HYPE is not a spec market.
  });

  it("takes the venue's leverage, tiers, the live fee and the coin mark", () => {
    const btc = markets[0];
    expect(btc?.maxLeverage).toBe(40);
    expect(btc?.tiers).toHaveLength(2);
    expect(btc?.rules.feeRate.equals(LIVE_FEE_RATE)).toBe(true);
    expect(btc?.rules.liquidation?.kind).toBe("venueIsolated");
    expect(btc?.mark).toEqual({ kind: "icon", icon: { src: "/coins/btc.svg", licence: "MIT", source: "@web3icons/core@4.0.62" } });
    expect(markets[2]?.change24h?.toFixed(6)).toBe("-0.007483");
    expect(markets[2]?.stats.openInterest?.toFixed(2)).toBe("1069697200.00");
  });

  it("prices a simulated position with the venue's liquidation and fee", () => {
    const sol = markets[2];
    if (sol === undefined) throw new Error("SOL is listed in the fixture");
    const position: Position = {
      id: "live-sol",
      marketSymbol: "SOL-USD",
      direction: "long",
      leverage: 5,
      margin: exact("70"),
      size: exact("350"),
      entryPrice: exact("187.01"),
      autoClose: {},
    };
    // maxLeverage 20 in the fixture: l = 2.5%, liquidation 187.01 × 0.8 ÷ 0.975.
    expect(snapshot(position, exact("187.01"), sol.rules).liquidationPrice.toFixed(6)).toBe("153.444103");
    expect(exact("350").times(sol.rules.feeRate).toFixed(4)).toBe("0.1575");
  });

  it("picks gainers and losers from the listed markets only", () => {
    const { gainers, losers } = gainersAndLosers(markets);
    expect(gainers.map((m) => m.baseAsset)).toEqual(["ARB", "BTC", "ETH"]);
    expect(losers.map((m) => m.baseAsset)).toEqual(["SOL", "DOGE"]);
  });

  it("clamps a remembered leverage to the venue's maximum before the Safe check", () => {
    const btc = markets[0];
    const doge = markets[3];
    if (btc === undefined || doge === undefined) throw new Error("listed in the fixture");
    expect(liveRememberedLeverage(5, btc)).toBe(5);
    expect(liveRememberedLeverage(80, btc)).toBe(3);
    expect(liveRememberedLeverage(undefined, doge)).toBe(3);
  });

  it("falls back to the venue's maximum when it is below 3X", () => {
    const body = [
      { universe: [{ name: "LDO", szDecimals: 0, maxLeverage: 2 }], marginTables: [] },
      [{ markPx: "0.2410", prevDayPx: "0.2410" }],
    ];
    const [ldo] = listedMarkets(parseMetaAndAssetCtxs(body));
    if (ldo === undefined) throw new Error("LDO is listed in this body");
    expect(liveRememberedLeverage(undefined, ldo)).toBe(2);
    expect(liveRememberedLeverage(25, ldo)).toBe(2);
    expect(liveRememberedLeverage(1, ldo)).toBe(1);
  });
});

describe("reconnect backoff", () => {
  it("waits 1, 2, 4, 8, 16 seconds, then 30", () => {
    expect([1, 2, 3, 4, 5, 6, 12].map(reconnectDelay)).toEqual([1_000, 2_000, 4_000, 8_000, 16_000, 30_000, BACKOFF_CEILING_MS]);
    expect(() => reconnectDelay(0)).toThrow();
  });
});

function liveSession() {
  const scheduler = new ManualScheduler(T0);
  const transport = new FakeTransport();
  const data = new LiveMarketData(transport, scheduler);
  const events: MarketDataEvent[] = [];
  data.subscribe((event) => events.push(event));
  return { scheduler, transport, data, events };
}

describe("out of order marks", () => {
  it("drops a mark older than the last one and accepts one at the same time or later", () => {
    const at = fresh(T0);
    expect(markArrived(at, T0 - 1)).toEqual({ freshness: at, restoredFrom: undefined, accepted: false });
    expect(markArrived(at, T0).accepted).toBe(true);
    expect(markArrived(at, T0 + 1).freshness.lastMarkAt).toBe(T0 + 1);
  });
});

describe("live market data", () => {
  it("loads the snapshot, then subscribes each listed market on one socket", async () => {
    const { transport, data, events } = liveSession();
    transport.answers.push(metaFixture.response);
    expect(data.source).toBe("live");
    data.start();
    expect(data.state("SOL-USD")).toBe("loading");
    expect(data.canWrite("SOL-USD")).toBe(false);
    await settle();
    expect(transport.infoRequests).toEqual([{ type: "metaAndAssetCtxs" }]);
    expect(transport.sockets).toHaveLength(1);
    transport.socket.handlers.onOpen();
    expect(transport.socket.sent.map((text) => JSON.parse(text) as unknown)).toEqual(
      ["BTC", "ETH", "SOL", "DOGE", "ARB"].map((coin) => ({ method: "subscribe", subscription: { type: "activeAssetCtx", coin } })),
    );
    expect(data.state("SOL-USD")).toBe("live");
    expect(data.canWrite("SOL-USD")).toBe(true);
    expect(data.state("PENGU-USD")).toBe("stale");
    expect(data.canWrite("PENGU-USD")).toBe(false);
    expect(events.some((e) => e.type === "markets")).toBe(true);
  });

  it("updates prices from the socket and ignores a frame with an invalid mark", async () => {
    const { transport, data } = liveSession();
    transport.answers.push(metaFixture.response);
    data.start();
    await settle();
    transport.socket.handlers.onOpen();
    for (const frame of frames) transport.socket.handlers.onMessage(frame);
    expect(data.market("SOL-USD")?.price.toFixed()).toBe("187.34");
    expect(data.market("BTC-USD")?.price.toFixed()).toBe("118150");
  });

  it("goes Stale 10 s after the last valid mark, disables writes, and restores with the gap", async () => {
    const { scheduler, transport, data, events } = liveSession();
    transport.answers.push(metaFixture.response);
    data.start();
    await settle();
    transport.socket.handlers.onOpen();
    transport.socket.handlers.onMessage(frames[1] ?? "");
    const lastMark = scheduler.now();
    scheduler.advance(STALE_AFTER_MS - 1_000);
    expect(data.state("SOL-USD")).toBe("live");
    transport.socket.handlers.onMessage(frames[3] ?? ""); // invalid mark: does not refresh
    scheduler.advance(1_000);
    expect(data.state("SOL-USD")).toBe("stale");
    expect(data.canWrite("SOL-USD")).toBe(false);
    expect(PRICES_DELAYED).toBe("Prices delayed. Trading resumes when prices update.");
    expect(events).toContainEqual({ type: "stale", symbol: "SOL-USD", since: lastMark });
    scheduler.advance(25_000);
    transport.socket.handlers.onMessage(frames[1] ?? "");
    expect(data.state("SOL-USD")).toBe("live");
    const restored = events.find((e) => e.type === "restored");
    expect(restored?.type === "restored" && restored.gap).toEqual({
      staleSince: lastMark,
      restoredAt: scheduler.now(),
      firstRestoredMark: exact("187.34"),
      candles: [],
    });
  });

  it("makes every market Stale at once when the socket closes, and reconnects with backoff", async () => {
    const { scheduler, transport, data, events } = liveSession();
    transport.answers.push(metaFixture.response);
    data.start();
    await settle();
    transport.socket.handlers.onOpen();
    transport.socket.handlers.onClose();
    expect(data.markets().every((m) => data.state(m.symbol) === "stale")).toBe(true);
    expect(events.at(-1)).toEqual({ type: "connection", state: "closed", retryInMs: 1_000 });
    transport.answers.push(new Error("offline"));
    scheduler.advance(1_000);
    await settle();
    expect(events.at(-1)).toEqual({ type: "connection", state: "closed", retryInMs: 2_000 });
    transport.answers.push(metaFixture.response);
    scheduler.advance(2_000);
    await settle();
    expect(transport.infoRequests).toHaveLength(3);
    expect(data.state("SOL-USD")).toBe("live");
    expect(events.filter((e) => e.type === "restored")).toHaveLength(5);
    transport.socket.handlers.onOpen();
    transport.socket.handlers.onMessage(frames[1] ?? ""); // real data
    scheduler.advance(HEALTHY_AFTER_MS); // and the connection held 30 s: the backoff starts again
    transport.socket.handlers.onClose();
    expect(events.at(-1)).toEqual({ type: "connection", state: "closed", retryInMs: 1_000 });
  });

  it("sends a ping every 50 s so the venue does not close a quiet socket", async () => {
    const { scheduler, transport, data } = liveSession();
    transport.answers.push(metaFixture.response, metaFixture.response, metaFixture.response);
    data.start();
    await settle();
    transport.socket.handlers.onOpen();
    const pings = () => transport.socket.sent.filter((text) => text === PING_MESSAGE).length;
    expect(PING_MESSAGE).toBe('{"method":"ping"}');
    const run = async (ms: number) => {
      for (let elapsed = 0; elapsed < ms; elapsed += 5_000) {
        scheduler.advance(Math.min(5_000, ms - elapsed));
        transport.socket.handlers.onMessage(frames[1] ?? "");
        await settle();
      }
    };
    await run(PING_EVERY_MS - 5_000);
    expect(pings()).toBe(0);
    await run(5_000);
    expect(pings()).toBe(1);
    await run(PING_EVERY_MS);
    expect(pings()).toBe(2);
    expect(transport.sockets).toHaveLength(1);
    expect(data.state("SOL-USD")).toBe("live");
    data.stop();
  });

  it("never lets a snapshot requested earlier replace a newer socket price", async () => {
    const { scheduler, transport, data } = liveSession();
    let answer: (value: unknown) => void = () => undefined;
    transport.answers.push(metaFixture.response, new Promise((resolve) => (answer = resolve)));
    data.start();
    await settle();
    transport.socket.handlers.onOpen();
    scheduler.advance(60_000); // refresh requested now, answer still in flight
    scheduler.advance(1_000);
    transport.socket.handlers.onMessage(frames[1] ?? ""); // SOL 187.34, newer than the request
    answer(metaFixture.response); // carries SOL 187.01 from before
    await settle();
    expect(data.market("SOL-USD")?.price.toFixed()).toBe("187.34");
    expect(data.market("BTC-USD")?.price.toFixed()).toBe("118142.72");
    expect(data.state("SOL-USD")).toBe("live");
    data.stop();
  });

  it("backs off 1, 2, 4, 8, 16, then 30 s against a socket that opens and closes at once (B1)", async () => {
    const { scheduler, transport, data, events } = liveSession();
    const delays: number[] = [];
    data.subscribe((event) => {
      if (event.type === "connection" && event.state === "closed" && event.retryInMs !== undefined) delays.push(event.retryInMs);
    });
    for (let cycle = 0; cycle < 7; cycle += 1) transport.answers.push(metaFixture.response);
    data.start();
    for (let cycle = 0; cycle < 7; cycle += 1) {
      await settle();
      transport.socket.handlers.onOpen();
      transport.socket.handlers.onMessage(frames[0] ?? ""); // a subscription answer is not data
      transport.socket.handlers.onClose();
      scheduler.advance(delays.at(-1) ?? 0);
    }
    expect(delays).toEqual([1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000]);
    expect(events.some((e) => e.type === "error")).toBe(false);
    data.stop();
  });

  it("replaces a socket that has been silent for twice the ping interval (B2)", async () => {
    const { scheduler, transport, data, events } = liveSession();
    transport.answers.push(metaFixture.response, new Error("refresh failed"), metaFixture.response);
    data.start();
    await settle();
    transport.socket.handlers.onOpen();
    const first = transport.socket;
    scheduler.advance(LIVENESS_WINDOW_MS - 1_000);
    await settle();
    expect(first.closed).toBe(false);
    expect(first.sent.filter((text) => text === PING_MESSAGE)).toHaveLength(1);
    scheduler.advance(1_000);
    await settle();
    expect(first.closed).toBe(true);
    expect(events).toContainEqual({ type: "connection", state: "closed", retryInMs: 1_000 });
    scheduler.advance(1_000);
    await settle();
    expect(transport.sockets).toHaveLength(2);
    data.stop();
  });

  it("replaces a silent socket exactly 100 s after its last frame, not on the next tick", async () => {
    const scheduler = new ManualScheduler(T0);
    const transport = new FakeTransport();
    // A slow freshness tick, so only the deadline timer can catch the silence on time.
    const data = new LiveMarketData(transport, scheduler, { checkEveryMs: 7_000 });
    transport.answers.push(metaFixture.response, metaFixture.response);
    data.start();
    await settle();
    transport.socket.handlers.onOpen();
    scheduler.advance(30_500);
    transport.socket.handlers.onMessage(JSON.stringify({ channel: "pong" })); // last frame at +30.5 s
    const first = transport.socket;
    scheduler.advance(LIVENESS_WINDOW_MS - 1);
    expect(first.closed).toBe(false);
    scheduler.advance(1);
    expect(first.closed).toBe(true);
    data.stop();
  });

  it("counts a pong as a sign of life", async () => {
    const { scheduler, transport, data } = liveSession();
    transport.answers.push(metaFixture.response, metaFixture.response, metaFixture.response);
    data.start();
    await settle();
    transport.socket.handlers.onOpen();
    for (let step = 0; step < 4; step += 1) {
      scheduler.advance(PING_EVERY_MS);
      transport.socket.handlers.onMessage(JSON.stringify({ channel: "pong" }));
      await settle();
    }
    expect(transport.sockets).toHaveLength(1);
    expect(transport.socket.closed).toBe(false);
    data.stop();
  });

  it("aborts the snapshot request in flight and closes the socket when stopped (B3)", async () => {
    const { transport, data } = liveSession();
    transport.answers.push(new Promise(() => undefined));
    data.start();
    const signal = transport.signals[0];
    expect(signal?.aborted).toBe(false);
    data.stop();
    expect(signal?.aborted).toBe(true);
    await settle();
    expect(transport.sockets).toHaveLength(0);

    const second = liveSession();
    second.transport.answers.push(metaFixture.response);
    second.data.start();
    await settle();
    second.transport.socket.handlers.onOpen();
    second.data.stop();
    expect(second.transport.socket.closed).toBe(true);
    expect(second.transport.signals.every((s) => s?.aborted === true)).toBe(true);
  });

  it("keeps backing off when a connection delivers one mark and drops before 30 s (N3)", async () => {
    const { scheduler, transport, data } = liveSession();
    const delays: number[] = [];
    data.subscribe((event) => {
      if (event.type === "connection" && event.state === "closed" && event.retryInMs !== undefined) delays.push(event.retryInMs);
    });
    for (let cycle = 0; cycle < 6; cycle += 1) transport.answers.push(metaFixture.response);
    data.start();
    for (let cycle = 0; cycle < 6; cycle += 1) {
      await settle();
      transport.socket.handlers.onOpen();
      transport.socket.handlers.onMessage(frames[1] ?? ""); // one valid mark
      scheduler.advance(HEALTHY_AFTER_MS - 1_000);
      transport.socket.handlers.onClose(); // drops before it held 30 s
      scheduler.advance(delays.at(-1) ?? 0);
    }
    expect(delays).toEqual([1_000, 2_000, 4_000, 8_000, 16_000, 30_000]);
    data.stop();
  });

  it("reports venue error frames", async () => {
    const { transport, data, events } = liveSession();
    transport.answers.push(metaFixture.response);
    data.start();
    await settle();
    transport.socket.handlers.onOpen();
    transport.socket.handlers.onMessage(JSON.stringify({ channel: "error", data: "Invalid subscription" }));
    expect(events).toContainEqual({ type: "venueError", message: "Invalid subscription" });
    data.stop();
  });

  it("keeps a healthy socket when a periodic refresh fails (M1)", async () => {
    const { scheduler, transport, data, events } = liveSession();
    transport.answers.push(metaFixture.response, new Error("REST down"));
    data.start();
    await settle();
    transport.socket.handlers.onOpen();
    transport.socket.handlers.onMessage(frames[1] ?? "");
    scheduler.advance(60_000);
    await settle();
    expect(events).toContainEqual({ type: "error", message: "REST down" });
    expect(transport.socket.closed).toBe(false);
    expect(transport.sockets).toHaveLength(1);
    expect(events.filter((e) => e.type === "connection" && e.state === "closed")).toHaveLength(0);
    data.stop();
  });

  it("refreshes the snapshot once a minute while connected, and stops cleanly", async () => {
    const { scheduler, transport, data } = liveSession();
    transport.answers.push(metaFixture.response, metaFixture.response);
    data.start();
    await settle();
    transport.socket.handlers.onOpen();
    scheduler.advance(60_000);
    await settle();
    expect(transport.infoRequests).toHaveLength(2);
    data.stop();
    expect(transport.socket.closed).toBe(true);
    scheduler.advance(120_000);
    await settle();
    expect(transport.infoRequests).toHaveLength(2);
  });
});

describe("restored prices wait for the gap check (N2)", () => {
  const solLong: Position = {
    id: "sol-long",
    marketSymbol: "SOL-USD",
    direction: "long",
    leverage: 5,
    margin: exact("70"),
    size: exact("350"),
    entryPrice: exact("187.01"),
    autoClose: {},
  };
  const candleAt = (openTime: number, low: string) => ({
    t: openTime, T: openTime + 59_999, s: "SOL", i: "1m", o: "187.0", c: "187.0", h: "188.0", l: low, v: "1.0", n: 1,
  });

  function session(positions: readonly Position[]) {
    const scheduler = new ManualScheduler(T0);
    const transport = new FakeTransport();
    const data = new LiveMarketData(transport, scheduler, { openPositions: (symbol) => (symbol === "SOL-USD" ? positions : []) });
    const events: MarketDataEvent[] = [];
    data.subscribe((event) => events.push(event));
    return { scheduler, transport, data, events };
  }

  async function staleSol(s: ReturnType<typeof session>) {
    s.transport.answers.push(metaFixture.response);
    s.data.start();
    await settle();
    s.transport.socket.handlers.onOpen();
    s.transport.socket.handlers.onMessage(frames[1] ?? "");
    const lastMark = s.scheduler.now();
    s.scheduler.advance(20_000);
    expect(s.data.state("SOL-USD")).toBe("stale");
    s.events.length = 0;
    return lastMark;
  }

  it("emits restored before the price when the market has no open position, without asking for candles", async () => {
    const s = session([]);
    await staleSol(s);
    s.transport.socket.handlers.onMessage(frames[1] ?? "");
    expect(s.events.map((e) => e.type)).toEqual(["restored", "price"]);
    expect(s.transport.infoRequests).toHaveLength(1);
    expect(s.data.state("SOL-USD")).toBe("live");
  });

  it("holds the market Stale until the candles answer, then emits restored, the gap check and only then the price", async () => {
    const s = session([solLong]);
    const lastMark = await staleSol(s);
    let answer: (value: unknown) => void = () => undefined;
    s.transport.answers.push(new Promise((resolve) => (answer = resolve)));
    s.transport.socket.handlers.onMessage(frames[1] ?? "");
    expect(s.events.filter((e) => e.type === "price")).toHaveLength(0);
    expect(s.data.state("SOL-USD")).toBe("stale");
    expect(s.data.canWrite("SOL-USD")).toBe(false);
    expect(s.data.canFill("SOL-USD")).toBe(false);
    expect(s.transport.infoRequests.at(-1)).toEqual({
      type: "candleSnapshot",
      req: { coin: "SOL", interval: "1m", startTime: lastMark, endTime: s.scheduler.now() },
    });
    s.scheduler.advance(1_000);
    s.transport.socket.handlers.onMessage(frames[1] ?? ""); // a later mark while waiting: kept, not shown
    expect(s.events.filter((e) => e.type === "price")).toHaveLength(0);
    answer([candleAt(lastMark + 5_000, "150.00")]); // below the line (153.444...): liquidated in the gap
    await settle();
    expect(s.events.map((e) => e.type)).toEqual(["restored", "gapChecked", "price"]);
    const checked = s.events[1];
    expect(checked?.type === "gapChecked" && checked.outcome).toEqual({
      liquidated: true,
      price: snapshot(solLong, exact("187.34"), listedMarkets(venueSnapshot())[2]?.rules ?? DEMO_RULES).liquidationPrice,
      at: lastMark + 5_000,
      basis: "candle",
    });
    const price = s.events[2];
    expect(price?.type === "price" && price.at).toBe(s.scheduler.now());
    expect(s.data.state("SOL-USD")).toBe("live");
  });

  it("checks on the restored mark alone when the candles do not come within 5 s", async () => {
    const s = session([solLong]);
    await staleSol(s);
    s.transport.answers.push(new Promise(() => undefined));
    s.transport.socket.handlers.onMessage(frames[1] ?? "");
    s.scheduler.advance(GAP_CANDLES_TIMEOUT_MS - 1);
    expect(s.events).toHaveLength(0);
    s.scheduler.advance(1);
    expect(s.events.map((e) => e.type)).toEqual(["restored", "gapChecked", "price"]);
    const checked = s.events[1];
    expect(checked?.type === "gapChecked" && checked.outcome).toEqual({ liquidated: false });
  });

  it("drops a pending restore when the connection is lost, and restores from the original gap later", async () => {
    const s = session([solLong]);
    const lastMark = await staleSol(s);
    s.transport.answers.push(new Promise(() => undefined));
    s.transport.socket.handlers.onMessage(frames[1] ?? "");
    s.transport.socket.handlers.onClose();
    expect(s.events.some((e) => e.type === "restored")).toBe(false);
    s.transport.answers.push(metaFixture.response, new Promise(() => undefined));
    s.scheduler.advance(1_000);
    await settle();
    s.scheduler.advance(GAP_CANDLES_TIMEOUT_MS);
    const restored = s.events.find((e) => e.type === "restored" && e.market.symbol === "SOL-USD");
    expect(restored?.type === "restored" && restored.gap.staleSince).toBe(lastMark);
  });
});

describe("demo market data", () => {
  it("walks the demo markets, never goes Stale and never touches the network", () => {
    const scheduler = new ManualScheduler(T0);
    const data = createMarketData({ source: "demo", seed: 7n }, scheduler);
    expect(data).toBeInstanceOf(DemoMarketData);
    expect(data.source).toBe("demo");
    const before = data.market("SOL-USD")?.price.toFixed();
    data.start();
    scheduler.advance(5_000);
    expect(data.market("SOL-USD")?.price.toFixed()).not.toBe(before);
    expect(data.state("SOL-USD")).toBe("live");
    expect(data.canWrite("SOL-USD")).toBe(true);
    expect(data.market("PENGU-USD")?.mark).toEqual({ kind: "monogram", letter: "P" });
    expect(data.canFill("SOL-USD")).toBe(true);
    data.stop();
  });

  it("starts from every §7 market and its fixtures, in the spec's order", () => {
    const data = createMarketData({ source: "demo", seed: 7n }, new ManualScheduler(T0));
    expect(data.markets().map((m) => m.baseAsset)).toEqual([
      "BTC", "ETH", "XRP", "SOL", "LTC", "UNI", "ADA", "TRX", "DOGE", "PENGU", "JUP",
      "DOT", "BNB", "LINK", "ARB", "SUSHI", "SUI", "AVAX", "NEAR", "RENDER", "LDO", "TIA",
    ]);
    expect(data.market("TIA-USD")?.price.toFixed()).toBe("1.62");
    expect(data.market("SUI-USD")?.change24h?.toFixed()).toBe("0.1745");
    expect(data.market("DOT-USD")?.change24h?.toFixed()).toBe("-0.0115");
    expect([data.market("LINK-USD"), data.market("AVAX-USD"), data.market("LDO-USD")].map((m) => [m?.name, m?.price.toFixed(), m?.change24h?.toFixed(), m?.maxLeverage])).toEqual([
      ["Chainlink", "18.42", "0.018", 10],
      ["Avalanche", "24.36", "0.142", 10],
      ["Lido DAO", "1.12", "-0.1491", 5],
    ]);
    for (const retired of ["SKY-USD", "PUMP-USD", "RAY-USD", "HIVE-USD", "OM-USD"]) expect(data.market(retired), retired).toBeUndefined();
    expect(data.market("SOL-USD")?.stats.volume24h?.toFixed()).toBe("5930000000");
    expect(data.market("SOL-USD")?.rules).toBe(DEMO_RULES);
  });

  it("chooses live with an injected transport, never both", () => {
    const data = createMarketData({ source: "live", transport: new FakeTransport() }, new ManualScheduler(T0));
    expect(data).toBeInstanceOf(LiveMarketData);
  });
});

describe("candles", () => {
  const candles = parseCandles(candleFixture.response);
  const start = candleFixture.request.req.startTime;

  it("asks for 24 hours of 15 minute candles for market detail, and reads the 24h high", () => {
    expect(dayCandleRequest("SOL", T0)).toEqual({
      type: "candleSnapshot",
      req: { coin: "SOL", interval: "15m", startTime: T0 - 86_400_000, endTime: T0 },
    });
    expect(high24h(candles, start + 5 * 60_000)?.toFixed()).toBe("188.1");
    expect(high24h([], T0)).toBeUndefined();
  });

  it("asks for 1 minute candles across a gap, 15 minute ones past 5,000 minutes", () => {
    const gap = { staleSince: start, restoredAt: start + 5 * 60_000, firstRestoredMark: exact("187") };
    expect(gapCandleRequest("SOL", gap).req.interval).toBe("1m");
    expect(gapCandleRequest("SOL", { ...gap, restoredAt: start + 5_001 * 60_000 }).req.interval).toBe("15m");
  });

  it("liquidates across a gap from the candles, at the line, at the start of the crossing candle", () => {
    const gap = { staleSince: start, restoredAt: start + 5 * 60_000, firstRestoredMark: exact("187.00") };
    expect(checkGap("long", exact("186.20"), gap, candles)).toEqual({
      liquidated: true,
      price: exact("186.20"),
      at: start + 2 * 60_000,
      basis: "candle",
    });
    expect(checkGap("long", exact("185.00"), gap, candles)).toEqual({ liquidated: false });
    expect(checkGap("short", exact("188.10"), gap, candles).liquidated).toBe(true);
  });
});
