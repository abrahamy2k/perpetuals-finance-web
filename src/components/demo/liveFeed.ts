import type { Decimal } from "@/core/decimal";
import type { LiveMarket, LiveTransport, MarketDataEvent, Scheduler } from "@/core/live";
import { LiveMarketData, chartCandleRequests, closes, high24h, parseCandles, systemScheduler } from "@/core/live";
import type { GapOutcome } from "@/core/staleGap";
import type { Position } from "@/core/types";
import type { ChartPoints, PricePoint } from "./priceHistory";
import { MINUTE } from "./priceHistory";

/**
 * Live prices as the screens read them. The venue can send many prices a second; the screens draw at most
 * twice a second, so the feed gathers what arrives and hands over one view at a time. No React here.
 */

/** At most two draws a second. */
export const DRAW_EVERY_MS = 500;
/** A chart request that has not answered in this long has failed. */
export const CHART_TIMEOUT_MS = 8_000;
/** Prices of the visit are all kept this long, then one a minute: a long visit stays small. */
const TRAIL_FULL_MS = 2 * MINUTE;
const TRAIL_MS = 1440 * MINUTE;

/** The chart of one market, and the highest price of its last 24 hours. */
export interface ChartSeries {
  readonly status: "loading" | "ready" | "error";
  readonly points: ChartPoints;
  readonly high24h: Decimal | undefined;
}

export const NO_POINTS: ChartPoints = { minute: [], hour: [], day: [] };

export interface FeedView {
  readonly markets: ReadonlyMap<string, LiveMarket>;
  /** The markets as of the last snapshot, once a minute: what lists are ordered by, so rows do not jump. */
  readonly ranking: ReadonlyMap<string, LiveMarket>;
  readonly lastUpdate: ReadonlyMap<string, number>;
  readonly stale: ReadonlySet<string>;
  readonly charts: ReadonlyMap<string, ChartSeries>;
}

/** Adds a price to the prices of the visit and thins the old ones to the last of each minute. */
export function appendTrail(points: readonly PricePoint[], point: PricePoint): PricePoint[] {
  const full = point.t - TRAIL_FULL_MS;
  const kept: PricePoint[] = [];
  for (const p of points) {
    if (p.t <= point.t - TRAIL_MS) continue;
    const previous = kept.at(-1);
    if (p.t < full && previous && Math.floor(previous.t / MINUTE) === Math.floor(p.t / MINUTE)) kept.pop();
    kept.push(p);
  }
  kept.push(point);
  return kept;
}

/** The candles, then the prices of the visit since the last one. */
function extended(candles: readonly PricePoint[], trail: readonly PricePoint[]): PricePoint[] {
  const last = candles.at(-1)?.t ?? 0;
  return [...candles, ...trail.filter((p) => p.t > last)];
}

/**
 * Every price of the visit, after the candles from before it. A candle closes at a trade and the visit's
 * prices are marks, a hair apart: a close just before the first mark is left out, so the two never meet as a step.
 */
function lastMinutes(candles: readonly PricePoint[], trail: readonly PricePoint[]): PricePoint[] {
  const first = trail[0];
  return first ? [...candles.filter((p) => p.t <= first.t - MINUTE / 4), ...trail] : [...candles];
}

export type GapHandler = (positionId: string, outcome: Extract<GapOutcome, { liquidated: true }>) => void;

interface Candles {
  readonly status: "loading" | "ready" | "error";
  readonly hour: readonly PricePoint[];
  readonly day: readonly PricePoint[];
  readonly high24h: Decimal | undefined;
  /** Prices were delayed since: asked again the next time the chart is opened, or at once if it is. */
  readonly outdated: boolean;
}

export class LiveFeed {
  readonly data: LiveMarketData;
  private readonly listeners = new Set<() => void>();
  private readonly markets = new Map<string, LiveMarket>();
  private ranking: ReadonlyMap<string, LiveMarket> = new Map();
  private readonly lastUpdate = new Map<string, number>();
  private readonly trails = new Map<string, PricePoint[]>();
  private readonly candles = new Map<string, Candles>();
  private readonly requests = new Map<string, AbortController>();
  private open: string | undefined;
  private view: FeedView = { markets: new Map(), ranking: new Map(), lastUpdate: new Map(), stale: new Set(), charts: new Map() };
  /** Nothing is drawn before the visit starts: its first view then has every market. */
  private shown = false;
  private drawnAt = -Infinity;
  private drawing: unknown;
  private positions: () => readonly Position[] = () => [];
  private onGap: GapHandler = () => undefined;

  constructor(
    private readonly transport: LiveTransport,
    private readonly scheduler: Scheduler = systemScheduler,
  ) {
    this.data = new LiveMarketData(transport, scheduler, {
      openPositions: (symbol) => this.positions().filter((p) => p.marketSymbol === symbol),
    });
    this.data.subscribe((event) => this.receive(event));
  }

  /** What the gap check needs from the account, and what it does with a liquidation it finds. */
  readonly connect = (positions: () => readonly Position[], onGap: GapHandler): void => {
    this.positions = positions;
    this.onGap = onGap;
  };

  /** The visit starts: the first view, with the prices the account was placed around. */
  show(): void {
    this.shown = true;
    this.flush();
  }

  start(): void {
    this.data.start();
  }

  stop(): void {
    this.data.stop();
    for (const request of this.requests.values()) request.abort();
    this.requests.clear();
    this.scheduler.clearTimeout(this.drawing);
    this.drawing = undefined;
  }

  readonly get = (): FeedView => this.view;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** The chart on screen. Its candles are kept for the visit and asked for again only after a gap or a failure. */
  readonly openChart = (symbol: string | undefined): void => {
    this.open = symbol;
    if (symbol === undefined) return;
    const known = this.candles.get(symbol);
    if (known === undefined || known.status === "error" || known.outdated) this.load(symbol);
  };

  private receive(event: MarketDataEvent): void {
    switch (event.type) {
      case "markets":
        for (const market of event.markets) this.markets.set(market.symbol, market);
        this.ranking = new Map(event.markets.map((market) => [market.symbol, market] as const));
        break;
      case "price": {
        const { symbol, price } = event.market;
        this.markets.set(symbol, event.market);
        this.lastUpdate.set(symbol, event.at);
        const trail = this.trails.get(symbol) ?? [];
        const last = trail.at(-1);
        // Only the last price between two draws is ever on screen, so only that one is kept.
        const replaced = last !== undefined && (last.t === event.at || (this.shown && last.t > this.drawnAt));
        const rest = replaced ? trail.slice(0, -1) : trail;
        if (!last || event.at >= last.t) this.trails.set(symbol, appendTrail(rest, { t: event.at, p: price.toNumber() }));
        break;
      }
      case "gapChecked":
        // Before the fresh price: the position is gone when the screens draw it.
        if (event.outcome.liquidated) this.onGap(event.positionId, event.outcome);
        break;
      case "restored": {
        const known = this.candles.get(event.market.symbol);
        if (known) this.candles.set(event.market.symbol, { ...known, outdated: true });
        if (known && this.open === event.market.symbol) this.load(event.market.symbol);
        break;
      }
      case "stale":
        break;
      default:
        return;
    }
    this.draw();
  }

  /** Now if the last draw is old enough, otherwise when it will be. */
  private draw(): void {
    if (!this.shown || this.drawing !== undefined) return;
    const wait = this.drawnAt + DRAW_EVERY_MS - this.scheduler.now();
    if (wait <= 0) this.flush();
    else this.drawing = this.scheduler.setTimeout(() => this.flush(), wait);
  }

  private flush(): void {
    this.scheduler.clearTimeout(this.drawing);
    this.drawing = undefined;
    this.drawnAt = this.scheduler.now();
    this.view = {
      markets: new Map([...this.markets.values()].sort((a, b) => a.order - b.order).map((m) => [m.symbol, m] as const)),
      ranking: this.ranking,
      lastUpdate: new Map(this.lastUpdate),
      stale: new Set([...this.markets.keys()].filter((symbol) => this.data.state(symbol) === "stale")),
      charts: new Map([...this.candles].map(([symbol, c]) => [symbol, this.series(symbol, c)] as const)),
    };
    for (const listener of this.listeners) listener();
  }

  private series(symbol: string, candles: Candles): ChartSeries {
    if (candles.status !== "ready") return { status: candles.status, points: NO_POINTS, high24h: undefined };
    const trail = this.trails.get(symbol) ?? [];
    return {
      status: "ready",
      points: { minute: lastMinutes(candles.hour, trail), hour: extended(candles.hour, trail), day: extended(candles.day, trail) },
      high24h: candles.high24h,
    };
  }

  private load(symbol: string): void {
    if (this.requests.has(symbol)) return;
    const coin = this.markets.get(symbol)?.baseAsset;
    if (coin === undefined) return;
    const before = this.candles.get(symbol);
    // After a gap the points it already has stay on screen until the new ones arrive.
    if (before?.status !== "ready") this.candles.set(symbol, { status: "loading", hour: [], day: [], high24h: undefined, outdated: false });
    const request = new AbortController();
    this.requests.set(symbol, request);
    const now = this.scheduler.now();
    const asks = chartCandleRequests(coin, now);
    const timer = this.scheduler.setTimeout(() => {
      request.abort();
      done(undefined);
    }, CHART_TIMEOUT_MS);
    const done = (answer: { readonly hour: Candles["hour"]; readonly day: Candles["day"]; readonly high24h: Decimal | undefined } | undefined) => {
      if (this.requests.get(symbol) !== request) return;
      this.requests.delete(symbol);
      this.scheduler.clearTimeout(timer);
      if (answer && answer.hour.length > 0 && answer.day.length > 0) this.candles.set(symbol, { status: "ready", ...answer, outdated: false });
      else if (before?.status !== "ready") this.candles.set(symbol, { status: "error", hour: [], day: [], high24h: undefined, outdated: false });
      this.draw();
    };
    Promise.all([this.transport.postInfo(asks.hour, request.signal), this.transport.postInfo(asks.day, request.signal)])
      .then(([hour, day]) => {
        const five = parseCandles(day);
        done({ hour: closes(parseCandles(hour), now), day: closes(five, now), high24h: high24h(five, now) });
      })
      .catch(() => done(undefined));
    this.draw();
  }
}
