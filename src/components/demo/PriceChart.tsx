"use client";

import { useId, useState } from "react";
import { price } from "@/core/format";
import { exact } from "@/core/decimal";
import type { ChartRange, PricePoint } from "./priceHistory";
import { CHART_RANGES, inRange } from "./priceHistory";

const WIDTH = 370;
const HEIGHT = 168;
const PAD = 6;

/** The chart's path and area for a set of points, scaled into the box with a little headroom. */
export function chartPaths(points: readonly PricePoint[]): { line: string; area: string; last: { x: number; y: number } } {
  if (points.length < 2) return { line: "", area: "", last: { x: WIDTH, y: HEIGHT / 2 } };
  const t0 = points[0]?.t ?? 0;
  const t1 = points.at(-1)?.t ?? 1;
  const prices = points.map((p) => p.p);
  const lo = Math.min(...prices);
  const hi = Math.max(...prices);
  const span = hi - lo || hi * 0.001 || 1;
  const x = (t: number) => ((t - t0) / (t1 - t0 || 1)) * WIDTH;
  const y = (p: number) => PAD + (1 - (p - lo) / span) * (HEIGHT - 2 * PAD);
  const coords = points.map((p) => `${x(p.t).toFixed(1)},${y(p.p).toFixed(1)}`);
  const line = `M${coords.join("L")}`;
  const lastPoint = points.at(-1) ?? { t: t1, p: hi };
  return { line, area: `${line}L${WIDTH},${HEIGHT}L0,${HEIGHT}Z`, last: { x: x(lastPoint.t), y: y(lastPoint.p) } };
}

/**
 * The M2 and P2 price chart (Figma 1487:2244, 1506:2564): an area in the brand teal, the last price
 * marked, and range chips. The points are the demo's scripted prices; Stale draws it in grey.
 */
export function PriceChart({
  points,
  now,
  label,
  stale = false,
}: {
  readonly points: readonly PricePoint[];
  readonly now: number;
  readonly label: string;
  readonly stale?: boolean;
}) {
  const [range, setRange] = useState<ChartRange>("1h");
  const gradient = useId();
  const shown = inRange(points, range, now);
  const { line, area, last } = chartPaths(shown);
  const first = shown[0]?.p;
  const end = shown.at(-1)?.p;
  const summary =
    first !== undefined && end !== undefined ? `${label}, ${range}: from ${price(exact(first.toFixed(8)))} to ${price(exact(end.toFixed(8)))}` : label;
  const colour = stale ? "var(--color-text-secondary)" : "var(--color-brand-accent)";

  return (
    <figure className="flex flex-col gap-16">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="h-[168px] w-full" preserveAspectRatio="none" role="img" aria-label={summary}>
        <defs>
          <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={colour} stopOpacity={stale ? 0.16 : 0.42} />
            <stop offset="100%" stopColor={colour} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={area} fill={`url(#${gradient})`} />
        <path d={line} fill="none" stroke={colour} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
        <circle cx={last.x} cy={last.y} r={3} fill="var(--color-text-primary)" />
      </svg>
      <div role="group" aria-label="Chart range" className="flex justify-center gap-8">
        {CHART_RANGES.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={option === range}
            onClick={() => setRange(option)}
            className={`type-label-chip h-36 min-w-44 rounded-full px-8 ${option === range ? "demo-glass text-text-primary" : "text-text-secondary"}`}
          >
            {option}
          </button>
        ))}
      </div>
    </figure>
  );
}
