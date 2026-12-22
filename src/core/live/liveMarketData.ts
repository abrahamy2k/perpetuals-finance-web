import { liquidationPriceOf } from "../position";
import type { GapCandle } from "../staleGap";
import { liquidationDuringGap } from "../staleGap";
import { reconnectDelay } from "./backoff";
import { gapCandleRequest } from "./candles";
import type { LiveMarket } from "./markets";
import { listedMarkets, withContext } from "./markets";
import type {
  FeedState,
  MarketData,
  MarketDataEvent,
  MarketDataListener,
  OpenPositions,
  RestoredGap,
  Scheduler,
} from "./marketData";
import { systemScheduler } from "./marketData";
import type { Freshness } from "./stale";
import { age, connectionLost, fresh, isStale, markArrived } from "./stale";
import {
  VENUE_INFO_URL,
  VENUE_SOCKET_URL,
  PING_EVERY_MS,
  PING_MESSAGE,
  VenueFormatError,
  activeAssetCtxSubscription,
  metaAndAssetCtxsRequest,
  parseCandles,
  parseMetaAndAssetCtxs,
  parseSocketMessage,
} from "./venue";

/**
 * Live market data: a `metaAndAssetCtxs` snapshot on start, on every
 * reconnect and once a minute; one WebSocket with an `activeAssetCtx` subscription per listed
 * market. Read only, no key. Nothing here signs a request, places an order or reads an account.
 */

export interface SocketHandlers {
  onOpen(): void;
  onMessage(text: string): void;
  onClose(): void;
}

export interface SocketConnection {
  send(text: string): void;
  close(): void;
}

/** Network access, injected: the browser's fetch and WebSocket in the app, fakes in tests. */
export interface LiveTransport {
  /** POST /info. The signal aborts the request when the session stops or the connection is replaced. */
  postInfo(body: unknown, signal?: AbortSignal): Promise<unknown>;
  openSocket(url: string, handlers: SocketHandlers): SocketConnection;
}

export function browserTransport(): LiveTransport {
  return {
    async postInfo(body, signal) {
      const response = await fetch(VENUE_INFO_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        ...(signal === undefined ? {} : { signal }),
      });
      if (!response.ok) throw new Error(`The venue answered ${response.status}`);
      return (await response.json()) as unknown;
    },
    openSocket(url, handlers) {
      const socket = new WebSocket(url);
      socket.addEventListener("open", () => handlers.onOpen());
      socket.addEventListener("message", (event: MessageEvent<unknown>) => {
        if (typeof event.data === "string") handlers.onMessage(event.data);
      });
      socket.addEventListener("close", () => handlers.onClose());
      socket.addEventListener("error", () => socket.close());
      return { send: (text) => socket.send(text), close: () => socket.close() };
    },
  };
}

/**
 * A socket that has delivered nothing, not even a pong, for twice the ping interval is dead:
 * it is closed and replaced (a half open connection can keep accepting sends).
 */
export const LIVENESS_WINDOW_MS = 2 * PING_EVERY_MS;

/**
 * The backoff starts again from 1 s only after a connection has held: it delivered a valid asset
 * context and stayed open at least 30 s from when the socket opened. A socket that delivers one mark
 * and drops keeps backing off.
 */
export const HEALTHY_AFTER_MS = 30_000;

/** A connection whose request and socket have not both answered this long after it was asked for is lost, and tried again. */
export const CONNECT_TIMEOUT_MS = 15_000;

/** The gap's candles are waited for at most this long; then the check runs on the restored mark alone. */
export const GAP_CANDLES_TIMEOUT_MS = 5_000;

export interface LiveOptions {
  /** How often the snapshot refreshes while connected. */
  readonly refreshEveryMs?: number;
  /** How often freshness is checked. */
  readonly checkEveryMs?: number;
  /** Open simulated positions of a market, for the gap check on Restored. */
  readonly openPositions?: OpenPositions;
}

/** A market whose prices are back while its gap check waits for candles: it stays Stale until then. */
interface PendingRestore {
  readonly gap: RestoredGap;
  latest: LiveMarket;
  latestAt: number;
}

export class LiveMarketData implements MarketData {
  readonly source = "live" as const;
  private readonly listeners = new Set<MarketDataListener>();
  private readonly listed = new Map<string, LiveMarket>();
  private readonly freshness = new Map<string, Freshness>();
  private readonly subscribed = new Set<string>();
  private readonly refreshEveryMs: number;
  private readonly checkEveryMs: number;
  private socket: SocketConnection | undefined;
  private timers: unknown[] = [];
  private running = false;
  private loaded = false;
  private attempt = 0;
  /** Time of the last frame of any kind on the current socket; undefined while no socket is open. */
  private lastInboundAt: number | undefined;
  /** True once the current connection has delivered a valid asset context. */
  private healthy = false;
  /** When the current socket opened; the backoff resets only if it held 30 s with real data. */
  private openedAt: number | undefined;
  private readonly pending = new Map<string, PendingRestore>();
  private readonly openPositions: OpenPositions;
  /** Aborts the info requests of the current connection when it is stopped or replaced. */
  private requests = new AbortController();
  /** Bumped on every stop and reconnect, so late answers from an old connection are dropped. */
  private generation = 0;

  constructor(
    private readonly transport: LiveTransport,
    private readonly scheduler: Scheduler = systemScheduler,
    options: LiveOptions = {},
  ) {
    this.refreshEveryMs = options.refreshEveryMs ?? 60_000;
    this.checkEveryMs = options.checkEveryMs ?? 1_000;
    this.openPositions = options.openPositions ?? (() => []);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.connect();
    this.scheduleCheck();
  }

  stop(): void {
    this.running = false;
    this.generation += 1;
    this.requests.abort();
    this.lastInboundAt = undefined;
    for (const timer of this.timers) this.scheduler.clearTimeout(timer);
    this.timers = [];
    const socket = this.socket;
    this.socket = undefined;
    socket?.close();
  }

  subscribe(listener: MarketDataListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  markets(): readonly LiveMarket[] {
    return [...this.listed.values()].sort((a, b) => a.order - b.order);
  }

  market(symbol: string): LiveMarket | undefined {
    return this.listed.get(symbol);
  }

  state(symbol: string): FeedState {
    if (!this.loaded) return "loading";
    const freshness = this.freshness.get(symbol);
    if (freshness === undefined || !this.listed.has(symbol)) return "stale";
    return isStale(freshness) || this.pending.has(symbol) ? "stale" : "live";
  }

  canWrite(symbol: string): boolean {
    return this.state(symbol) === "live";
  }

  canFill(symbol: string): boolean {
    return this.state(symbol) === "live";
  }

  private emit(event: MarketDataEvent): void {
    for (const listener of this.listeners) listener(event);
  }

  private later(task: () => void, delayMs: number): void {
    const handle = this.scheduler.setTimeout(() => {
      this.timers = this.timers.filter((timer) => timer !== handle);
      task();
    }, delayMs);
    this.timers.push(handle);
  }

  private scheduleCheck(): void {
    this.later(() => {
      if (!this.running) return;
      this.ageAll();
      this.scheduleCheck();
    }, this.checkEveryMs);
  }

  /**
   * Liveness as a deadline: the socket is replaced exactly 100 s after its last frame. The timer
   * sleeps until the deadline and, if a frame moved it meanwhile, sleeps again until the new one.
   */
  private armLiveness(generation: number): void {
    const last = this.lastInboundAt;
    if (last === undefined) return;
    this.later(() => {
      if (!this.running || generation !== this.generation || this.lastInboundAt === undefined) return;
      if (this.scheduler.now() - this.lastInboundAt < LIVENESS_WINDOW_MS) {
        this.armLiveness(generation);
        return;
      }
      this.emit({ type: "error", message: "No message from the venue within the liveness window: reconnecting" });
      this.lost();
    }, Math.max(last + LIVENESS_WINDOW_MS - this.scheduler.now(), 0));
  }

  private ageAll(): void {
    const now = this.scheduler.now();
    for (const [symbol, before] of this.freshness) {
      const after = age(before, now);
      this.freshness.set(symbol, after);
      if (!isStale(before) && after.staleSince !== undefined) this.emit({ type: "stale", symbol, since: after.staleSince });
    }
  }

  private connect(): void {
    const generation = ++this.generation;
    this.requests.abort();
    this.requests = new AbortController();
    this.healthy = false;
    this.openedAt = undefined;
    this.pending.clear();
    this.emit({ type: "connection", state: "connecting" });
    // A request or a socket that never answers would hold the reconnection for as long as the browser waits.
    this.later(() => {
      if (!this.running || generation !== this.generation || this.openedAt !== undefined) return;
      this.emit({ type: "error", message: "The venue did not answer in time: reconnecting" });
      this.lost();
    }, CONNECT_TIMEOUT_MS);
    const requestedAt = this.scheduler.now();
    this.transport
      .postInfo(metaAndAssetCtxsRequest(), this.requests.signal)
      .then((body) => {
        if (generation !== this.generation) return;
        this.applySnapshot(body, requestedAt);
        this.openSocket(generation);
      })
      .catch((error: unknown) => {
        if (generation !== this.generation) return;
        this.emit({ type: "error", message: error instanceof Error ? error.message : String(error) });
        this.lost();
      });
  }

  private openSocket(generation: number): void {
    this.subscribed.clear();
    this.socket = this.transport.openSocket(VENUE_SOCKET_URL, {
      onOpen: () => {
        if (generation !== this.generation) return;
        this.lastInboundAt = this.scheduler.now();
        this.openedAt = this.lastInboundAt;
        this.emit({ type: "connection", state: "open" });
        this.subscribeListed();
        this.scheduleRefresh(generation);
        this.schedulePing(generation);
        this.armLiveness(generation);
      },
      onMessage: (text) => {
        if (generation !== this.generation) return;
        this.lastInboundAt = this.scheduler.now();
        this.receive(text);
      },
      onClose: () => {
        if (generation === this.generation) this.lost();
      },
    });
  }

  /** Heartbeat every 50 s: the venue closes a socket after 60 s without a message. */
  private schedulePing(generation: number): void {
    this.later(() => {
      if (!this.running || generation !== this.generation) return;
      this.socket?.send(PING_MESSAGE);
      this.schedulePing(generation);
    }, PING_EVERY_MS);
  }

  private scheduleRefresh(generation: number): void {
    this.later(() => {
      if (!this.running || generation !== this.generation) return;
      const requestedAt = this.scheduler.now();
      this.transport
        .postInfo(metaAndAssetCtxsRequest(), this.limited(CONNECT_TIMEOUT_MS))
        .then((body) => {
          if (generation !== this.generation) return;
          this.applySnapshot(body, requestedAt);
          this.subscribeListed();
        })
        .catch((error: unknown) => {
          if (generation === this.generation) {
            this.emit({ type: "error", message: error instanceof Error ? error.message : String(error) });
          }
        })
        .finally(() => {
          if (generation === this.generation) this.scheduleRefresh(generation);
        });
    }, this.refreshEveryMs);
  }

  /**
   * A signal for a request that ends with its connection, or after `ms` without an answer. The minute's
   * refresh uses it: one that never answers would otherwise be the last one of the visit.
   */
  private limited(ms: number): AbortSignal {
    const own = new AbortController();
    const connection = this.requests.signal;
    if (connection.aborted) own.abort();
    else connection.addEventListener("abort", () => own.abort(), { once: true });
    this.later(() => own.abort(), ms);
    return own.signal;
  }

  private subscribeListed(): void {
    for (const market of this.markets()) {
      if (this.subscribed.has(market.baseAsset)) continue;
      this.socket?.send(activeAssetCtxSubscription(market.baseAsset));
      this.subscribed.add(market.baseAsset);
    }
  }

  /**
   * A snapshot is stamped with the time it was requested, so a price it carries never replaces a
   * newer one from the socket that arrived while the request was in flight.
   */
  private applySnapshot(body: unknown, requestedAt: number): void {
    const markets = listedMarkets(parseMetaAndAssetCtxs(body));
    const symbols = new Set(markets.map((market) => market.symbol));
    for (const symbol of [...this.listed.keys()]) if (!symbols.has(symbol)) this.listed.delete(symbol);
    for (const market of markets) {
      const known = this.listed.get(market.symbol);
      this.listed.set(market.symbol, market);
      if (!this.arrived(market, requestedAt, known === undefined) && known !== undefined) {
        // Older than the price shown: keep the newer price and figures, take the venue's rules.
        this.listed.set(market.symbol, { ...market, price: known.price, change24h: known.change24h, stats: known.stats });
      }
    }
    this.loaded = true;
    this.emit({ type: "markets", markets: this.markets() });
  }

  private receive(text: string): void {
    let message;
    try {
      message = parseSocketMessage(text);
    } catch (error) {
      if (error instanceof VenueFormatError) {
        this.emit({ type: "error", message: error.message });
        return;
      }
      throw error;
    }
    if (message.kind === "error") {
      this.emit({ type: "venueError", message: message.message });
      return;
    }
    if (message.kind !== "assetContext" || message.context === undefined) return;
    const market = this.listed.get(`${message.coin}-USD`);
    if (market === undefined) return;
    const updated = withContext(market, message.context);
    if (this.arrived(updated, this.scheduler.now(), false)) this.listed.set(updated.symbol, updated);
    if (!this.healthy) {
      this.healthy = true;
      this.emit({ type: "connection", state: "delivering" });
    }
  }

  /**
   * A valid mark for a market: fresh again, and the end of a gap if it was Stale. Returns false,
   * changing nothing, for a mark older than the last one.
   */
  private arrived(market: LiveMarket, at: number, first: boolean): boolean {
    const before = this.freshness.get(market.symbol);
    if (first || before === undefined) {
      this.freshness.set(market.symbol, fresh(at));
      this.emit({ type: "price", market, at });
      return true;
    }
    const waiting = this.pending.get(market.symbol);
    if (waiting !== undefined) {
      // The gap check is still running: keep the newest mark for when it ends, show nothing yet.
      if (at >= waiting.latestAt) {
        waiting.latest = market;
        waiting.latestAt = at;
      }
      return false;
    }
    if (at < before.lastMarkAt) return false;
    // A mark 10 s or more after the last one ends a gap, also when the clock that checks it did not run
    // meanwhile (a tab asleep, a computer woken up).
    const aged = age(before, at);
    if (aged.staleSince === undefined) {
      this.freshness.set(market.symbol, markArrived(before, at).freshness);
      this.emit({ type: "price", market, at });
      return true;
    }
    this.restore(market, at, { staleSince: aged.staleSince, restoredAt: at, firstRestoredMark: market.price });
    return false;
  }

  /**
   * Prices are back after a gap. The gap check runs first: `restored`, then one
   * `gapChecked` per open position, and only then the fresh price. A market with no open position
   * needs no candles and is restored at once; one with positions waits for its candles (at most 5 s,
   * then the restored mark alone decides) and stays Stale meanwhile. Other markets are never held.
   */
  private restore(market: LiveMarket, at: number, gap: RestoredGap): void {
    const positions = this.openPositions(market.symbol);
    if (positions.length === 0) {
      this.finishRestore({ gap: { ...gap, candles: [] }, latest: market, latestAt: at }, []);
      return;
    }
    const waiting: PendingRestore = { gap, latest: market, latestAt: at };
    this.pending.set(market.symbol, waiting);
    const generation = this.generation;
    let done = false;
    const finish = (candles: readonly GapCandle[]) => {
      if (done || generation !== this.generation || this.pending.get(market.symbol) !== waiting) return;
      done = true;
      this.pending.delete(market.symbol);
      this.finishRestore({ ...waiting, gap: { ...gap, candles } }, positions);
    };
    this.later(() => finish([]), GAP_CANDLES_TIMEOUT_MS);
    this.transport
      .postInfo(gapCandleRequest(market.baseAsset, gap), this.requests.signal)
      .then((body) =>
        finish(parseCandles(body).map(({ openTime, closeTime, high, low }) => ({ openTime, closeTime, high, low }))),
      )
      .catch(() => finish([]));
  }

  private finishRestore(restore: PendingRestore, positions: ReturnType<OpenPositions>): void {
    const { gap, latest, latestAt } = restore;
    const market = this.listed.get(latest.symbol) ?? latest;
    this.emit({ type: "restored", market, gap });
    for (const position of positions) {
      const outcome = liquidationDuringGap(position.direction, liquidationPriceOf(position, market.rules), {
        staleSince: gap.staleSince,
        restoredAt: gap.restoredAt,
        firstRestoredMark: gap.firstRestoredMark,
        candles: gap.candles ?? [],
      });
      this.emit({ type: "gapChecked", positionId: position.id, symbol: market.symbol, outcome });
    }
    const updated = { ...market, price: latest.price, change24h: latest.change24h, stats: latest.stats };
    this.listed.set(updated.symbol, updated);
    this.freshness.set(updated.symbol, fresh(latestAt));
    this.emit({ type: "price", market: updated, at: latestAt });
  }

  /** The connection is gone: every market Stale at once, then reconnect with backoff. */
  private lost(): void {
    if (!this.running) return;
    const held = this.healthy && this.openedAt !== undefined && this.scheduler.now() - this.openedAt >= HEALTHY_AFTER_MS;
    if (held) this.attempt = 0;
    this.healthy = false;
    this.openedAt = undefined;
    this.pending.clear();
    this.generation += 1;
    this.requests.abort();
    this.lastInboundAt = undefined;
    const socket = this.socket;
    this.socket = undefined;
    socket?.close();
    for (const [symbol, before] of this.freshness) {
      const after = connectionLost(before);
      this.freshness.set(symbol, after);
      if (!isStale(before) && after.staleSince !== undefined) this.emit({ type: "stale", symbol, since: after.staleSince });
    }
    this.attempt += 1;
    const delay = reconnectDelay(this.attempt);
    this.emit({ type: "connection", state: "closed", retryInMs: delay });
    this.later(() => {
      if (this.running) this.connect();
    }, delay);
  }
}
