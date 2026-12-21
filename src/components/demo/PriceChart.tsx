"use client";

import { useId, useState } from "react";
import { chartScale } from "@/core/chartScale";
import { liquidationPrice, price, riskPercent } from "@/core/format";
import type { Decimal } from "@/core/decimal";
import { exact } from "@/core/decimal";
import type { Direction } from "@/core/types";
import type { ChartRange, PricePoint } from "./priceHistory";
import { CHART_RANGES, inRange } from "./priceHistory";

const WIDTH = 370;
const HEIGHT = 168;
const PAD = 6;
/** P2 keeps its scale labels in a gutter right of the plot, so no series, reference line or mark can run through them. */
const LABEL_GUTTER = 60;
/** The current price mark, in CSS px: drawn as a round mark over the plot and held fully inside it. */
const MARK = 6;

/** The chart's path and area for a set of points, scaled into the box with a little headroom. */
export function chartPaths(
  points: readonly PricePoint[],
  domain?: { readonly low: number; readonly high: number },
): { line: string; area: string; last: { x: number; y: number } } {
  if (points.length < 2) return { line: "", area: "", last: { x: WIDTH, y: HEIGHT / 2 } };
  const t0 = points[0]?.t ?? 0;
  const t1 = points.at(-1)?.t ?? 1;
  const prices = points.map((p) => p.p);
  const lo = domain?.low ?? Math.min(...prices);
  const hi = domain?.high ?? Math.max(...prices);
  const span = hi - lo || hi * 0.001 || 1;
  const pad = domain ? 0 : PAD;
  const x = (t: number) => ((t - t0) / (t1 - t0 || 1)) * WIDTH;
  const y = (p: number) => pad + (1 - (p - lo) / span) * (HEIGHT - 2 * pad);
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
  references,
}: {
  readonly points: readonly PricePoint[];
  readonly now: number;
  readonly label: string;
  readonly stale?: boolean;
  /** P2 (flows.md §5 N, v2.6): a quiet scale, the entry dashed, the liquidation line (Danger colour only in Danger). */
  readonly references?:
    | { readonly entry: Decimal; readonly liquidation: Decimal; readonly mark: Decimal; readonly direction: Direction; readonly danger: boolean }
    | undefined;
}) {
  const [range, setRange] = useState<ChartRange>("1h");
  const gradient = useId();
  const shown = inRange(points, range, now);
  const prices = shown.map((p) => p.p);
  const scale =
    references && prices.length > 1
      ? chartScale(exact(Math.min(...prices).toFixed(8)), exact(Math.max(...prices).toFixed(8)), references.entry, references.liquidation, references.mark, references.direction)
      : undefined;
  const domain = scale ? { low: scale.low.toNumber(), high: scale.high.toNumber() } : undefined;
  const { line, area, last } = chartPaths(shown, domain);
  const first = shown[0]?.p;
  const end = shown.at(-1)?.p;
  const yOf = (value: Decimal) => (domain ? (1 - (value.toNumber() - domain.low) / (domain.high - domain.low || 1)) * 100 : 50);
  const referenceText = references
    ? ` Entry ${price(references.entry)}. Liquidation ${liquidationPrice(references.liquidation, references.direction)}, ${riskPercent(
        references.mark.minus(references.liquidation).abs().dividedBy(references.mark),
      )} ${references.direction === "long" ? "below" : "above"} the mark.`
    : "";
  const summary =
    (first !== undefined && end !== undefined ? `${label}, ${range}: from ${price(exact(first.toFixed(8)))} to ${price(exact(end.toFixed(8)))}.` : label) +
    referenceText;
  const liquidationColour = references?.danger ? "var(--color-risk-danger)" : "var(--color-text-secondary)";
  const colour = stale ? "var(--color-text-secondary)" : "var(--color-brand-accent)";

  return (
    <figure className={`flex flex-col ${scale && !scale.liquidationInside ? "gap-32" : "gap-16"}`}>
      <div className="relative">
      <div className="relative" style={scale ? { marginRight: LABEL_GUTTER } : undefined}>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="h-[168px] w-full" preserveAspectRatio="none" role="img" aria-label={summary}>
        {scale
          ? scale.gridlines.map((g) => (
              <line key={g.toString()} x1={0} x2={WIDTH} y1={(yOf(g) / 100) * HEIGHT} y2={(yOf(g) / 100) * HEIGHT} stroke="var(--color-border-subtle)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            ))
          : null}
        <defs>
          <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={colour} stopOpacity={stale ? 0.16 : 0.42} />
            <stop offset="100%" stopColor={colour} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={area} fill={`url(#${gradient})`} />
        <path d={line} fill="none" stroke={colour} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
        {references && scale ? (
          <>
            <line
              x1={0}
              x2={WIDTH}
              y1={(yOf(references.entry) / 100) * HEIGHT}
              y2={(yOf(references.entry) / 100) * HEIGHT}
              stroke="var(--color-text-muted)"
              strokeWidth={1}
              strokeDasharray="4 4"
              vectorEffect="non-scaling-stroke"
            />
            {scale.liquidationInside ? (
              <line
                x1={0}
                x2={WIDTH}
                y1={(yOf(references.liquidation) / 100) * HEIGHT}
                y2={(yOf(references.liquidation) / 100) * HEIGHT}
                stroke={liquidationColour}
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
            ) : null}
          </>
        ) : null}
      </svg>
      {shown.length > 1 ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute rounded-full bg-text-primary"
          style={{
            width: MARK,
            height: MARK,
            left: `clamp(0px, calc(${((last.x / WIDTH) * 100).toFixed(2)}% - ${MARK / 2}px), calc(100% - ${MARK}px))`,
            top: `clamp(0px, calc(${((last.y / HEIGHT) * 100).toFixed(2)}% - ${MARK / 2}px), calc(100% - ${MARK}px))`,
          }}
        />
      ) : null}
      </div>
      {references && scale ? (
        <div aria-hidden="true" className="type-wide-caption pointer-events-none absolute inset-0 tabular-nums">
          {scale.gridlines.map((g) => {
            const y = yOf(g);
            // Centred on its gridline in the gutter, held inside the chart at the top and bottom.
            const shift = y < 8 ? "" : y > 92 ? "-translate-y-full" : "-translate-y-1/2";
            return (
              <span key={g.toString()} className={`absolute right-0 text-text-muted ${shift}`} style={{ top: `${y}%` }}>
                {price(g)}
              </span>
            );
          })}
          <span className="absolute left-0 -translate-y-full bg-bg-canvas/80 pr-4 text-text-muted" style={{ top: `${yOf(references.entry)}%` }}>
            Entry {price(references.entry)}
          </span>
          {scale.liquidationInside ? (
            <span className="absolute left-0 -translate-y-full bg-bg-canvas/80 pr-4" style={{ top: `${yOf(references.liquidation)}%`, color: liquidationColour }}>
              Liquidation {liquidationPrice(references.liquidation, references.direction)}
            </span>
          ) : (
            <span className={`absolute left-0 whitespace-nowrap text-text-muted ${references.direction === "long" ? "top-full mt-2" : "bottom-full mb-2"}`}>
              {scale.edgeLabel}
            </span>
          )}
        </div>
      ) : null}
      </div>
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
