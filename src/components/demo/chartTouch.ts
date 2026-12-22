import type { Decimal } from "@/core/decimal";
import { exact } from "@/core/decimal";
import type { ChartRange, PricePoint } from "./priceHistory";

/** The point of the chart that is being read: always a real one of the series, with its time in words. */
export interface ChartReading {
  readonly index: number;
  readonly point: PricePoint;
  /** The price where the range starts, for the change up to the point. */
  readonly start: number;
  readonly time: string;
}

/** When a reading ends it stays here with `on` false, so the line can fade where it stood. */
export interface ChartTouchState {
  readonly on: boolean;
  readonly reading: ChartReading | undefined;
}

/**
 * What the finger is on. It lives outside React state, so a move redraws the line, the label and the
 * big price, and nothing else of the screen.
 */
export interface ChartTouch {
  readonly get: () => ChartTouchState;
  readonly show: (reading: ChartReading) => void;
  readonly end: () => void;
  readonly subscribe: (listener: () => void) => () => void;
}

export const AT_REST: ChartTouchState = { on: false, reading: undefined };

export function createChartTouch(): ChartTouch {
  let state = AT_REST;
  const listeners = new Set<() => void>();
  const set = (next: ChartTouchState) => {
    state = next;
    for (const listener of listeners) listener();
  };
  return {
    get: () => state,
    show: (reading) => {
      if (state.on && state.reading?.index === reading.index && state.reading.point === reading.point) return;
      set({ on: true, reading });
    },
    end: () => {
      if (state.on) set({ on: false, reading: state.reading });
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** The index of the point nearest in time; the earlier one when it is a tie. The points are in order. */
export function nearestIndex(points: readonly PricePoint[], t: number): number {
  let low = 0;
  let high = points.length - 1;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if ((points[middle]?.t ?? 0) < t) low = middle + 1;
    else high = middle;
  }
  const before = points[low - 1];
  const after = points[low];
  return before && after && t - before.t <= after.t - t ? low - 1 : low;
}

/** The point under a horizontal position of the plot, from 0 at its left edge to 1 at its right one. */
export function indexAt(points: readonly PricePoint[], fraction: number): number {
  const first = points[0]?.t ?? 0;
  const last = points.at(-1)?.t ?? first;
  return nearestIndex(points, first + Math.min(1, Math.max(0, fraction)) * (last - first));
}

/** Where a key takes the reading, or nothing when the key is not one of the chart's. */
export function indexAfterKey(key: string, shift: boolean, index: number, count: number): number | undefined {
  const step = shift ? 10 : 1;
  const last = count - 1;
  if (key === "ArrowLeft") return Math.max(0, index - step);
  if (key === "ArrowRight") return Math.min(last, index + step);
  if (key === "Home") return 0;
  if (key === "End") return last;
  return undefined;
}

const two = (value: number) => String(value).padStart(2, "0");

/** "14:32", with seconds on the one minute range, where every point shares its minute, and "Yesterday 14:32" on another day. */
export function pointTime(t: number, now: number, range: ChartRange): string {
  const at = new Date(t);
  const clock = `${two(at.getHours())}:${two(at.getMinutes())}${range === "1m" ? `:${two(at.getSeconds())}` : ""}`;
  return at.toDateString() === new Date(now).toDateString() ? clock : `Yesterday ${clock}`;
}

/** The price at its time, said aloud: "$186.20 at 14:32", "$186.20 yesterday at 18:05". */
export function spokenReading(amount: string, time: string): string {
  return time.startsWith("Yesterday ") ? `${amount} yesterday at ${time.slice("Yesterday ".length)}` : `${amount} at ${time}`;
}

/** The change from the start of the range to the point being read. */
export function changeAt(reading: ChartReading): Decimal | undefined {
  return reading.start === 0 ? undefined : chartPrice(reading.point.p).dividedBy(chartPrice(reading.start)).minus(1);
}

/** A chart's number as the exact figure the screen formats. */
export function chartPrice(value: number): Decimal {
  return exact(value.toFixed(8));
}
