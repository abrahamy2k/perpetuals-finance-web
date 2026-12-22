import type { Decimal } from "../decimal";
import { exact } from "../decimal";
import type { MarginTier } from "../types";

/**
 * Typed parsing of the venue's public, read only responses (Hyperliquid docs: info endpoint,
 * perpetuals, WebSocket subscriptions). Prices arrive as strings and become decimals without
 * passing through a binary float. Anything that does not match the documented shape is
 * refused with a `VenueFormatError`, never guessed.
 */

export const VENUE_INFO_URL = "https://api.hyperliquid.xyz/info";
export const VENUE_SOCKET_URL = "wss://api.hyperliquid.xyz/ws";

export class VenueFormatError extends Error {
  override readonly name = "VenueFormatError";
}

export interface VenueAsset {
  readonly name: string;
  readonly szDecimals: number;
  readonly maxLeverage: number;
  readonly isDelisted: boolean;
  readonly marginTableId: number | undefined;
}

export interface VenueAssetContext {
  readonly markPx: Decimal;
  readonly prevDayPx: Decimal | undefined;
  readonly funding: Decimal | undefined;
  readonly openInterest: Decimal | undefined;
  readonly dayNtlVlm: Decimal | undefined;
  readonly oraclePx: Decimal | undefined;
  readonly midPx: Decimal | undefined;
}

export interface VenueSnapshot {
  readonly assets: readonly { readonly asset: VenueAsset; readonly context: VenueAssetContext | undefined }[];
  readonly marginTables: ReadonlyMap<number, readonly MarginTier[]>;
}

export interface VenueCandle {
  readonly openTime: number;
  readonly closeTime: number;
  readonly open: Decimal;
  readonly high: Decimal;
  readonly low: Decimal;
  readonly close: Decimal;
}

export type VenueSocketMessage =
  | { readonly kind: "subscribed"; readonly coin: string | undefined }
  | { readonly kind: "pong" }
  | { readonly kind: "error"; readonly message: string }
  | { readonly kind: "assetContext"; readonly coin: string; readonly context: VenueAssetContext | undefined }
  | { readonly kind: "other"; readonly channel: string };

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function field(object: Json, key: string, where: string): unknown {
  if (!(key in object)) throw new VenueFormatError(`${where}: missing ${key}`);
  return object[key];
}

function text(value: unknown, where: string): string {
  if (typeof value !== "string") throw new VenueFormatError(`${where}: not a string`);
  return value;
}

function integer(value: unknown, where: string): number {
  if (typeof value !== "number" || !Number.isInteger(value)) throw new VenueFormatError(`${where}: not a whole number`);
  return value;
}

/** A decimal from the venue's string, or `undefined` when it is null, missing or not a number. */
function optionalDecimal(value: unknown): Decimal | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!/^-?\d+(\.\d+)?$/.test(trimmed)) return undefined;
  return exact(trimmed);
}

function decimal(value: unknown, where: string): Decimal {
  const parsed = optionalDecimal(value);
  if (parsed === undefined) throw new VenueFormatError(`${where}: not a decimal`);
  return parsed;
}

/** An asset context, or `undefined` when its mark is missing, not a number, zero or negative. */
export function parseAssetContext(value: unknown): VenueAssetContext | undefined {
  if (!isObject(value)) return undefined;
  const markPx = optionalDecimal(value.markPx);
  if (markPx === undefined || markPx.lessThanOrEqualTo(0)) return undefined;
  return {
    markPx,
    prevDayPx: optionalDecimal(value.prevDayPx),
    funding: optionalDecimal(value.funding),
    openInterest: optionalDecimal(value.openInterest),
    dayNtlVlm: optionalDecimal(value.dayNtlVlm),
    oraclePx: optionalDecimal(value.oraclePx),
    midPx: optionalDecimal(value.midPx),
  };
}

function parseAsset(value: unknown, index: number): VenueAsset {
  const where = `universe[${index}]`;
  if (!isObject(value)) throw new VenueFormatError(`${where}: not an object`);
  const maxLeverage = integer(field(value, "maxLeverage", where), `${where}.maxLeverage`);
  if (maxLeverage < 1) throw new VenueFormatError(`${where}.maxLeverage: below 1`);
  return {
    name: text(field(value, "name", where), `${where}.name`),
    szDecimals: integer(field(value, "szDecimals", where), `${where}.szDecimals`),
    maxLeverage,
    isDelisted: value.isDelisted === true,
    marginTableId: value.marginTableId === undefined ? undefined : integer(value.marginTableId, `${where}.marginTableId`),
  };
}

function parseMarginTables(value: unknown): Map<number, readonly MarginTier[]> {
  const tables = new Map<number, readonly MarginTier[]>();
  if (value === undefined) return tables;
  if (!Array.isArray(value)) throw new VenueFormatError("marginTables: not a list");
  value.forEach((entry: unknown, index) => {
    const where = `marginTables[${index}]`;
    if (!Array.isArray(entry) || entry.length !== 2) throw new VenueFormatError(`${where}: not an [id, table] pair`);
    const [id, table] = entry as [unknown, unknown];
    if (!isObject(table)) throw new VenueFormatError(`${where}: table is not an object`);
    const tiers = field(table, "marginTiers", where);
    if (!Array.isArray(tiers) || tiers.length === 0) throw new VenueFormatError(`${where}.marginTiers: empty`);
    tables.set(
      integer(id, `${where}.id`),
      tiers.map((tier: unknown, tierIndex) => {
        const at = `${where}.marginTiers[${tierIndex}]`;
        if (!isObject(tier)) throw new VenueFormatError(`${at}: not an object`);
        return {
          lowerBound: decimal(field(tier, "lowerBound", at), `${at}.lowerBound`),
          maxLeverage: integer(field(tier, "maxLeverage", at), `${at}.maxLeverage`),
        };
      }),
    );
  });
  return tables;
}

/** `metaAndAssetCtxs`: `[meta, contexts]`, one context per universe entry in the same order. */
export function parseMetaAndAssetCtxs(value: unknown): VenueSnapshot {
  if (!Array.isArray(value) || value.length !== 2) throw new VenueFormatError("metaAndAssetCtxs: not a [meta, contexts] pair");
  const [meta, contexts] = value as [unknown, unknown];
  if (!isObject(meta)) throw new VenueFormatError("meta: not an object");
  const universe = field(meta, "universe", "meta");
  if (!Array.isArray(universe)) throw new VenueFormatError("meta.universe: not a list");
  if (!Array.isArray(contexts) || contexts.length !== universe.length) {
    throw new VenueFormatError("asset contexts: not one per universe entry");
  }
  return {
    assets: universe.map((asset: unknown, index) => ({
      asset: parseAsset(asset, index),
      context: parseAssetContext(contexts[index]),
    })),
    marginTables: parseMarginTables(meta.marginTables),
  };
}

/** `candleSnapshot`: candles with numeric times and decimal prices. */
export function parseCandles(value: unknown): VenueCandle[] {
  if (!Array.isArray(value)) throw new VenueFormatError("candleSnapshot: not a list");
  return value.map((candle: unknown, index) => {
    const where = `candles[${index}]`;
    if (!isObject(candle)) throw new VenueFormatError(`${where}: not an object`);
    return {
      openTime: integer(field(candle, "t", where), `${where}.t`),
      closeTime: integer(field(candle, "T", where), `${where}.T`),
      open: decimal(field(candle, "o", where), `${where}.o`),
      high: decimal(field(candle, "h", where), `${where}.h`),
      low: decimal(field(candle, "l", where), `${where}.l`),
      close: decimal(field(candle, "c", where), `${where}.c`),
    };
  });
}

/** One WebSocket text frame. Unknown channels are reported, not thrown. */
export function parseSocketMessage(raw: string): VenueSocketMessage {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new VenueFormatError("socket message: not JSON");
  }
  if (!isObject(value)) throw new VenueFormatError("socket message: not an object");
  const channel = text(field(value, "channel", "socket message"), "socket message.channel");
  const data = value.data;
  if (channel === "subscriptionResponse") {
    const subscription = isObject(data) && isObject(data.subscription) ? data.subscription : undefined;
    return { kind: "subscribed", coin: typeof subscription?.coin === "string" ? subscription.coin : undefined };
  }
  if (channel === "pong") return { kind: "pong" };
  if (channel === "error") return { kind: "error", message: typeof data === "string" ? data : "" };
  if (channel === "activeAssetCtx") {
    if (!isObject(data)) throw new VenueFormatError("activeAssetCtx: no data");
    return {
      kind: "assetContext",
      coin: text(field(data, "coin", "activeAssetCtx"), "activeAssetCtx.coin"),
      context: parseAssetContext(data.ctx),
    };
  }
  return { kind: "other", channel };
}

/** Request bodies, read only. */
export const metaAndAssetCtxsRequest = (): { type: "metaAndAssetCtxs" } => ({ type: "metaAndAssetCtxs" });

/** Heartbeat: the venue closes a socket that has received no message for 60 s; it answers `{"channel":"pong"}`. */
export const PING_MESSAGE = JSON.stringify({ method: "ping" });
export const PING_EVERY_MS = 50_000;

export const activeAssetCtxSubscription = (coin: string): string =>
  JSON.stringify({ method: "subscribe", subscription: { type: "activeAssetCtx", coin } });

export type CandleInterval = "1m" | "5m" | "15m";

export const candleSnapshotRequest = (coin: string, interval: CandleInterval, startTime: number, endTime: number) =>
  ({ type: "candleSnapshot", req: { coin, interval, startTime, endTime } }) as const;
