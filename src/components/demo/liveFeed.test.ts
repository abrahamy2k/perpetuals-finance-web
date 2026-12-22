import { describe, expect, it, vi } from "vitest";
import { START_TIMEOUT_MS } from "@/core/live";
import saved from "@/core/live/saved/snapshot-2026-12-22.json";
import { FakeTransport, ManualScheduler, settle } from "@/core/live/testing";
import { seededPositions } from "@/core/seed";
import { CHART_TIMEOUT_MS, DRAW_EVERY_MS, LiveFeed, appendTrail } from "./liveFeed";
import type { PricePoint } from "./priceHistory";
import { MINUTE, pointsIn } from "./priceHistory";

const T0 = Date.UTC(2026, 11, 22, 14, 29, 30);
const frame = (coin: string, markPx: string) => JSON.stringify({ channel: "activeAssetCtx", data: { coin, ctx: { markPx, prevDayPx: "57.635", funding: "0.0000125", openInterest: "10", dayNtlVlm: "5" } } });
const candle = (t: number, width: number, close: string, low = close, high = close) => ({ t, T: t + width - 1, s: "SOL", i: "x", o: close, c: close, h: high, l: low, v: "1", n: 1 });
/** Sixty minutes and 288 fives, the last of each still open at `now`. */
const minutes = (now: number, close = "57.3") => Array.from({ length: 60 }, (_, i) => candle(Math.floor(now / MINUTE) * MINUTE - (59 - i) * MINUTE, MINUTE, close));
const fives = (now: number) => Array.from({ length: 288 }, (_, i) => candle(Math.floor(now / (5 * MINUTE)) * 5 * MINUTE - (287 - i) * 5 * MINUTE, 5 * MINUTE, "57.3", "56", i === 100 ? "59.2" : "57.4"));

async function visit() {
  const scheduler = new ManualScheduler(T0);
  const transport = new FakeTransport();
  transport.answers.push(saved.answer);
  const feed = new LiveFeed(transport, scheduler);
  const draws = vi.fn();
  feed.subscribe(draws);
  feed.start();
  await settle();
  transport.socket.handlers.onOpen();
  const price = (coin: string, mark: string) => transport.socket.handlers.onMessage(frame(coin, mark));
  price("SOL", "57.332");
  return { scheduler, transport, feed, draws, price };
}

describe("live prices as the screens read them", () => {
  it("shows nothing before the visit starts, then every market at once", async () => {
    const { feed, draws } = await visit();
    expect(draws).not.toHaveBeenCalled();
    expect(feed.get().markets.size).toBe(0);
    feed.show();
    expect(draws).toHaveBeenCalledTimes(1);
    expect(feed.get().markets.size).toBe(22);
    expect([...feed.get().markets.keys()][0]).toBe("BTC-USD");
    feed.stop();
  });

  it("draws at most twice a second, with the last price of each market", async () => {
    const { scheduler, feed, draws, price } = await visit();
    feed.show();
    draws.mockClear();
    for (let i = 0; i < 100; i += 1) {
      price("SOL", `57.${400 + i}`);
      price("BTC", `${45_000 + i}`);
      scheduler.advance(50);
    }
    scheduler.advance(DRAW_EVERY_MS);
    expect(draws.mock.calls.length).toBeLessThanOrEqual(11);
    expect(draws.mock.calls.length).toBeGreaterThanOrEqual(9);
    expect(feed.get().markets.get("SOL-USD")?.price.toString()).toBe("57.499");
    expect(feed.get().markets.get("BTC-USD")?.price.toString()).toBe("45099");
    feed.stop();
  });

  it("keeps the order of the lists for a minute while the figures move", async () => {
    const { scheduler, transport, feed, price } = await visit();
    feed.show();
    price("SOL", "80");
    scheduler.advance(DRAW_EVERY_MS);
    expect(feed.get().markets.get("SOL-USD")?.price.toString()).toBe("80");
    expect(feed.get().ranking.get("SOL-USD")?.price.toString()).toBe("57.332");
    transport.answers.push(saved.answer);
    for (let s = 0; s < 60; s += 5) {
      scheduler.advance(5_000);
      price("SOL", "80");
    }
    await settle();
    scheduler.advance(DRAW_EVERY_MS);
    expect(transport.infoRequests).toHaveLength(2);
    expect(feed.get().ranking).not.toBe(undefined);
    feed.stop();
  });

  it("marks the markets that stopped, and all of them when the connection is lost", async () => {
    const { scheduler, transport, feed, price } = await visit();
    feed.show();
    for (let s = 0; s < 12; s += 2) {
      scheduler.advance(2_000);
      price("SOL", "57.4");
    }
    scheduler.advance(DRAW_EVERY_MS);
    expect(feed.get().stale.has("SOL-USD")).toBe(false);
    expect(feed.get().stale.size).toBe(21);
    transport.socket.handlers.onClose();
    scheduler.advance(DRAW_EVERY_MS);
    expect(feed.get().stale.size).toBe(22);
    expect(feed.get().markets.get("SOL-USD")?.price.toString()).toBe("57.4");
    feed.stop();
  });
});

describe("the chart of a live market", () => {
  it("asks twice when it opens, joins the visit's prices to the candles, and does not ask again", async () => {
    const { scheduler, transport, feed, price } = await visit();
    feed.show();
    transport.answers.push(minutes(T0), fives(T0));
    feed.openChart("SOL-USD");
    expect(feed.get().charts.get("SOL-USD")?.status ?? "loading").toBe("loading");
    await settle();
    price("SOL", "57.350");
    scheduler.advance(3_000);
    price("SOL", "57.360");
    scheduler.advance(DRAW_EVERY_MS);
    const chart = feed.get().charts.get("SOL-USD")!;
    expect(chart.status).toBe("ready");
    expect(chart.high24h?.toString()).toBe("59.2");
    expect(transport.infoRequests.slice(1).map((r) => (r as { req: { interval: string } }).req.interval)).toEqual(["1m", "5m"]);
    const now = scheduler.now();
    for (const range of ["1m", "15m", "1h", "4h", "1d"] as const) {
      const drawn = pointsIn(chart.points, range, now);
      expect(drawn.at(-1)?.p, range).toBe(57.36);
      expect(drawn.every((p, i) => i === 0 || p.t > drawn[i - 1]!.t), range).toBe(true);
    }
    expect(pointsIn(chart.points, "1h", now).length).toBeGreaterThan(55);
    expect(pointsIn(chart.points, "4h", now).length).toBeGreaterThan(45);
    feed.openChart(undefined);
    feed.openChart("SOL-USD");
    expect(transport.infoRequests).toHaveLength(3);
    feed.stop();
  });

  it("says when it did not load, by error or by silence, and tries again", async () => {
    const { scheduler, transport, feed } = await visit();
    feed.show();
    transport.answers.push(new Error("blocked"), fives(T0));
    feed.openChart("SOL-USD");
    await settle();
    scheduler.advance(DRAW_EVERY_MS);
    expect(feed.get().charts.get("SOL-USD")?.status).toBe("error");
    transport.answers.push(new Promise(() => undefined), new Promise(() => undefined));
    feed.openChart("SOL-USD");
    scheduler.advance(DRAW_EVERY_MS);
    expect(feed.get().charts.get("SOL-USD")?.status).toBe("loading");
    scheduler.advance(CHART_TIMEOUT_MS + DRAW_EVERY_MS);
    expect(feed.get().charts.get("SOL-USD")?.status).toBe("error");
    transport.answers.push(minutes(scheduler.now()), fives(scheduler.now()));
    feed.openChart("SOL-USD");
    await settle();
    scheduler.advance(DRAW_EVERY_MS);
    expect(feed.get().charts.get("SOL-USD")?.status).toBe("ready");
    feed.stop();
  });

  it("asks again after a gap and keeps the points it has until the new ones come", async () => {
    const { scheduler, transport, feed, price } = await visit();
    feed.show();
    transport.answers.push(minutes(T0), fives(T0));
    feed.openChart("SOL-USD");
    await settle();
    scheduler.advance(START_TIMEOUT_MS * 2);
    expect(feed.get().stale.has("SOL-USD")).toBe(true);
    transport.answers.push(minutes(scheduler.now(), "57.9"), fives(scheduler.now()));
    price("SOL", "57.8");
    scheduler.advance(DRAW_EVERY_MS);
    expect(feed.get().stale.has("SOL-USD")).toBe(false);
    expect(feed.get().charts.get("SOL-USD")?.status).toBe("ready");
    expect(transport.infoRequests).toHaveLength(5);
    await settle();
    scheduler.advance(DRAW_EVERY_MS);
    expect(feed.get().charts.get("SOL-USD")?.points.hour[10]?.p).toBe(57.9);
    feed.stop();
  });
});

describe("a gap in the prices", () => {
  it("reports a liquidation the candles show, once, before the fresh price is drawn", async () => {
    const { scheduler, transport, feed, price } = await visit();
    feed.show();
    const positions = seededPositions((symbol) => feed.data.market(symbol))!;
    const seen: unknown[] = [];
    feed.connect(
      () => positions,
      (id, outcome) => seen.push([id, outcome.price.toDecimalPlaces(6).toString(), outcome.at, feed.get().markets.get("DOGE-USD")?.price.toString()]),
    );
    scheduler.advance(90_000);
    await settle();
    const crossed = Math.floor((T0 + 60_000) / MINUTE) * MINUTE;
    transport.answers.push([candle(crossed, MINUTE, "0.0450", "0.0440", "0.0474")]);
    price("DOGE", "0.0474");
    expect(seen).toEqual([]);
    await settle();
    expect(seen).toEqual([["demo-doge-long", "0.045357", crossed, "0.04742"]]);
    feed.stop();
  });
});

describe("the prices of a long visit", () => {
  it("are all kept for two minutes, then one a minute, for a day", () => {
    let trail: PricePoint[] = [];
    for (let s = 0; s <= 3 * 3600; s += 1) trail = appendTrail(trail, { t: T0 + s * 1000, p: s });
    expect(trail.at(-1)?.p).toBe(3 * 3600);
    expect(trail.length).toBeLessThan(121 + 181);
    expect(trail.filter((p) => p.t > trail.at(-1)!.t - MINUTE)).toHaveLength(60);
    expect(trail.every((p, i) => i === 0 || p.t > trail[i - 1]!.t)).toBe(true);
  });
});
