"use client";

import type { KeyboardEvent, PointerEvent } from "react";
import { useEffect, useRef } from "react";
import { price } from "@/core/format";
import type { ChartTouch } from "./chartTouch";
import { chartPrice, indexAfterKey, indexAt, pointTime, spokenReading } from "./chartTouch";
import type { ChartRange, PricePoint } from "./priceHistory";
import { useChartTouch } from "./useChartTouch";

/** A tap keeps its point this long. */
export const TAP_HOLD_MS = 2500;
/** A finger that rests this long is reading, not scrolling and not tapping. */
export const PRESS_MS = 180;
/** A finger that moves this far sideways is reading. */
const SIDEWAYS_PX = 4;

/** At the most, a character of the label, in px. */
const CHARACTER = 8.8;
/** A point above this share of the plot, in percent, would be under a label at the top. */
const POINT_CLEAR = 16;

const RANGE_NAMES: Record<ChartRange, string> = { "1m": "minute", "15m": "15 minutes", "1h": "hour", "4h": "4 hours", "1d": "day" };

interface Press {
  readonly id: number;
  readonly x: number;
  reading: boolean;
  timer: ReturnType<typeof setTimeout> | undefined;
}

/**
 * The part of a chart that answers the finger, the pointer and the keys: a slider over the plot that
 * moves from one real point to the next. The points are the ones drawn, held still while it is read.
 */
export function ChartPlot({
  touch,
  points,
  range,
  now,
  place,
  withPrice,
  onStart,
}: {
  readonly touch: ChartTouch;
  readonly points: readonly PricePoint[];
  readonly range: ChartRange;
  readonly now: number;
  /** Where a point is drawn, in percent of the plot. */
  readonly place: (point: PricePoint) => { readonly x: number; readonly y: number };
  /** The label carries the price too, where no big price does. */
  readonly withPrice: boolean;
  /** The chart holds its series still from here until the reading ends. */
  readonly onStart: () => void;
}) {
  const plot = useRef<HTMLDivElement>(null);
  const press = useRef<Press | undefined>(undefined);
  const hold = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const { on, reading } = useChartTouch(touch);

  const show = (index: number) => {
    const point = points[index];
    const start = points[0];
    if (!point || !start) return;
    clearTimeout(hold.current);
    if (!touch.get().on) onStart();
    touch.show({ index, point, start: start.p, time: pointTime(point.t, now, range) });
  };
  const showAt = (clientX: number) => {
    const box = plot.current?.getBoundingClientRect();
    if (box && box.width > 0) show(indexAt(points, (clientX - box.left) / box.width));
  };
  const drop = () => {
    clearTimeout(press.current?.timer);
    press.current = undefined;
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.pointerType === "mouse" || press.current) return;
    const { clientX, pointerId } = event;
    const next: Press = { id: pointerId, x: clientX, reading: false, timer: undefined };
    next.timer = setTimeout(() => {
      next.reading = true;
      showAt(clientX);
    }, PRESS_MS);
    press.current = next;
  };
  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerType === "mouse") return showAt(event.clientX);
    const current = press.current;
    if (!current || current.id !== event.pointerId) return;
    if (!current.reading && Math.abs(event.clientX - current.x) < SIDEWAYS_PX) return;
    clearTimeout(current.timer);
    current.reading = true;
    showAt(event.clientX);
  };
  const onPointerUp = (event: PointerEvent) => {
    const current = press.current;
    if (!current || current.id !== event.pointerId) return;
    drop();
    if (current.reading) return touch.end();
    showAt(event.clientX);
    hold.current = setTimeout(touch.end, TAP_HOLD_MS);
  };
  // The page took the gesture to scroll.
  const onPointerCancel = (event: PointerEvent) => {
    if (press.current?.id !== event.pointerId) return;
    drop();
    touch.end();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const { on: held, reading: current } = touch.get();
    if (event.key === "Escape" && held) {
      event.stopPropagation();
      return touch.end();
    }
    const next = indexAfterKey(event.key, event.shiftKey, held && current ? current.index : points.length - 1, points.length);
    if (next === undefined) return;
    event.preventDefault();
    show(next);
  };

  useEffect(() => {
    if (!on) return;
    const outside = (event: Event) => {
      if (event.target instanceof Node && !plot.current?.contains(event.target)) touch.end();
    };
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, [on, touch]);
  useEffect(
    () => () => {
      clearTimeout(hold.current);
      clearTimeout(press.current?.timer);
      touch.end();
    },
    [touch],
  );

  const last = points.length - 1;
  const at = on && reading ? { index: reading.index, point: reading.point, time: reading.time } : undefined;
  const resting = points[last];
  const point = at?.point ?? resting;
  const time = at?.time ?? (resting ? pointTime(resting.t, now, range) : "");
  const spot = reading ? place(reading.point) : undefined;
  const fade = on ? "demo-chart-point" : "demo-chart-point demo-chart-point-off";
  const said = reading ? (withPrice ? `${price(chartPrice(reading.point.p))} · ${reading.time}` : reading.time) : "";
  // One line, beside the point's line on the side with more room. A price and another day need more than half a plot:
  // in the middle of it the label stays inside, over the line, and under the point when that is up there too.
  const width = said.length * CHARACTER + 8;
  const rightHalf = spot ? spot.x >= 50 : false;

  return (
    <div
      ref={plot}
      role="slider"
      tabIndex={0}
      aria-label={`Price over the last ${RANGE_NAMES[range]}`}
      aria-orientation="horizontal"
      aria-valuemin={0}
      aria-valuemax={last}
      aria-valuenow={at?.index ?? last}
      aria-valuetext={point ? spokenReading(price(chartPrice(point.p)), time) : undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onPointerLeave={(event) => (event.pointerType === "mouse" ? touch.end() : undefined)}
      onKeyDown={onKeyDown}
      onBlur={touch.end}
      className="demo-chart-plot absolute inset-0 rounded-[8px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-accent"
    >
      {reading && spot ? (
        <div aria-hidden="true" data-chart-point={on ? "on" : "off"} className={`${fade} pointer-events-none absolute inset-0`}>
          <span className="absolute inset-y-0 w-px -translate-x-1/2 bg-text-muted" style={{ left: `${spot.x}%` }} />
          <span
            className="absolute size-10 -translate-x-1/2 -translate-y-1/2 rounded-full bg-text-primary ring-2 ring-bg-canvas"
            style={{ left: `${spot.x}%`, top: `${spot.y}%` }}
          />
          <span
            className="type-wide-caption absolute rounded-[6px] bg-bg-canvas/90 px-4 whitespace-nowrap tabular-nums text-text-primary"
            style={{
              top: withPrice && spot.y < POINT_CLEAR ? `calc(${spot.y}% + 8px)` : 0,
              [rightHalf ? "right" : "left"]: `min(${rightHalf ? 100 - spot.x : spot.x}% + 9px, 100% - ${width}px)`,
            }}
          >
            {said}
          </span>
        </div>
      ) : null}
    </div>
  );
}

/** What came after the point dims: the mask of the line and the area, in the plot's own units. */
export function DimAfterPoint({ id, touch, width, height, place }: { readonly id: string; readonly touch: ChartTouch; readonly width: number; readonly height: number; readonly place: (point: PricePoint) => { readonly x: number } }) {
  const { on, reading } = useChartTouch(touch);
  const x = reading ? (place(reading.point).x / 100) * width : width;
  return (
    <mask id={id} maskUnits="userSpaceOnUse" x={0} y={-2} width={width} height={height + 4}>
      <rect x={0} y={-2} width={x} height={height + 4} fill="white" />
      <rect x={x} y={-2} width={Math.max(0, width - x)} height={height + 4} fill="white" className="demo-chart-after" data-dim={on ? "on" : "off"} />
    </mask>
  );
}
