"use client";

import { hasLiquidationPrice } from "@/core/copy";
import { useId, useState, useSyncExternalStore } from "react";
import type { ChartScale } from "@/core/chartScale";
import { chartScale } from "@/core/chartScale";
import { liquidationPrice, price, riskPercent } from "@/core/format";
import type { Decimal } from "@/core/decimal";
import { exact } from "@/core/decimal";
import { distanceToLiquidation } from "@/core/math";
import type { Direction } from "@/core/types";
import { ChartPlot, DimAfterPoint } from "./ChartPlot";
import type { ChartTouch } from "./chartTouch";
import { createChartTouch } from "./chartTouch";
import type { ChartSeries } from "./liveFeed";
import type { ChartPoints, ChartRange, PricePoint } from "./priceHistory";
import { CHART_RANGES, pointsIn } from "./priceHistory";

const WIDTH = 370;
const HEIGHT = 168;
const PAD = 6;
/** The position chart keeps its scale labels in a gutter right of the plot, so no series, reference line or mark can run through them. */
const LABEL_GUTTER = 60;
/** Wide enough for the longest label of the scale: `$187.50` fits in the least, `$0.048000` needs more. */
const gutterFor = (labels: readonly string[]) => Math.max(LABEL_GUTTER, ...labels.map((label) => label.length * 9 - 3));
/** The current price mark, in CSS px: drawn as a round mark over the plot and held fully inside it. */
const MARK = 6;
/** An entry line above this share of the plot, in percent, has its label where the reading's two lines go. */
const ENTRY_CLEAR = 30;

type Domain = { readonly low: number; readonly high: number };

/** Where a point falls in the box, with a little headroom when the domain is the series' own. */
function plotter(points: readonly PricePoint[], domain?: Domain): (point: PricePoint) => { readonly x: number; readonly y: number } {
  const t0 = points[0]?.t ?? 0;
  const t1 = points.at(-1)?.t ?? 1;
  const prices = points.map((p) => p.p);
  const lo = domain?.low ?? Math.min(...prices);
  const hi = domain?.high ?? Math.max(...prices);
  const span = hi - lo || hi * 0.001 || 1;
  const pad = domain ? 0 : PAD;
  return ({ t, p }) => ({ x: ((t - t0) / (t1 - t0 || 1)) * WIDTH, y: pad + (1 - (p - lo) / span) * (HEIGHT - 2 * pad) });
}

/** The chart's path and area for a set of points, scaled into the box. */
export function chartPaths(points: readonly PricePoint[], domain?: Domain): { line: string; area: string; last: { x: number; y: number } } {
  const lastPoint = points.at(-1);
  if (points.length < 2 || !lastPoint) return { line: "", area: "", last: { x: WIDTH, y: HEIGHT / 2 } };
  const place = plotter(points, domain);
  const line = `M${points
    .map((point) => {
      const { x, y } = place(point);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join("L")}`;
  return { line, area: `${line}L${WIDTH},${HEIGHT}L0,${HEIGHT}Z`, last: place(lastPoint) };
}

interface PriceChartProps {
  readonly points: readonly PricePoint[] | ChartPoints;
  readonly now: number;
  readonly label: string;
  readonly stale?: boolean;
  /** On a position: a quiet scale, the entry dashed, the liquidation line (Danger colour only in Danger). */
  readonly references?:
    | { readonly entry: Decimal; readonly liquidation: Decimal; readonly mark: Decimal; readonly direction: Direction; readonly danger: boolean }
    | undefined;
  /** Given by a screen whose big price follows the reading; the label then carries only the time. */
  readonly touch?: ChartTouch | undefined;
}

/** A chart whose points may still be on their way, or may not have come. The price above it goes on. */
export function ChartOf({ chart, onRetry, ...props }: Omit<PriceChartProps, "points"> & { readonly chart: ChartSeries | undefined; readonly onRetry: () => void }) {
  if (chart?.status === "ready") return <PriceChart {...props} points={chart.points} />;
  // As tall as the chart and its ranges, so nothing below moves when it arrives.
  return (
    <div role="status" className="flex h-[220px] flex-col items-center justify-center gap-4">
      {chart?.status === "error" ? (
        <>
          <p className="type-wide-caption text-text-secondary">The chart could not load. Prices are still live.</p>
          <button type="button" onClick={onRetry} className="type-brand-link min-h-44 px-8 text-brand-accent-soft">
            Try again
          </button>
        </>
      ) : (
        <p className="type-wide-caption text-text-secondary">Loading the chart</p>
      )}
    </div>
  );
}

/**
 * The price chart of a market and of a position: an area in the brand teal, the last price
 * marked, and range chips. Stale draws it in grey. It can be read point by point: while it is, the
 * series holds still and the live price goes on around it.
 */
export function PriceChart({
  points,
  now,
  label,
  stale = false,
  references,
  touch: shared,
}: PriceChartProps) {
  const [range, setRange] = useState<ChartRange>("1h");
  const gradient = useId();
  const mask = useId();
  const [own] = useState(createChartTouch);
  const touch = shared ?? own;
  const reading = useSyncExternalStore(touch.subscribe, () => touch.get().on, () => false);
  const live = pointsIn(points, range, now);
  const prices = live.map((p) => p.p);
  const liveScale =
    references && prices.length > 1
      ? chartScale(exact(Math.min(...prices).toFixed(8)), exact(Math.max(...prices).toFixed(8)), references.entry, references.liquidation, references.mark, references.direction)
      : undefined;
  // What was drawn when the reading began, kept until it ends so no point slides under the finger.
  const [held, setHeld] = useState<{ readonly shown: readonly PricePoint[]; readonly scale: ChartScale | undefined }>();
  const { shown, scale } = reading && held ? held : { shown: live, scale: liveScale };
  const domain = scale ? { low: scale.low.toNumber(), high: scale.high.toNumber() } : undefined;
  const { line, area, last } = chartPaths(shown, domain);
  const at = plotter(shown, domain);
  const percent = (value: number, size: number) => Math.min(100, Math.max(0, (value / size) * 100));
  const place = (point: PricePoint) => {
    const { x, y } = at(point);
    return { x: percent(x, WIDTH), y: percent(y, HEIGHT) };
  };
  const readable = shown.length > 1;
  const gutter = gutterFor(scale?.gridlines.map((g) => price(g)) ?? []);
  const first = shown[0]?.p;
  const end = shown.at(-1)?.p;
  const yOf = (value: Decimal) => (domain ? (1 - (value.toNumber() - domain.low) / (domain.high - domain.low || 1)) * 100 : 50);
  const referenceText = references
    ? ` Entry ${price(references.entry)}. ${
        hasLiquidationPrice(references.liquidation)
          ? `Liquidation ${liquidationPrice(references.liquidation, references.direction)}, ${riskPercent(
              distanceToLiquidation(references.direction, references.mark, references.liquidation),
            )} ${references.direction === "long" ? "below" : "above"} the mark.`
          : "No liquidation price."
      }`
    : "";
  const summary =
    (first !== undefined && end !== undefined ? `${label}, ${range}: from ${price(exact(first.toFixed(8)))} to ${price(exact(end.toFixed(8)))}.` : label) +
    referenceText;
  const liquidationColour = references?.danger ? "var(--color-risk-danger)" : "var(--color-text-secondary)";
  const colour = stale ? "var(--color-text-secondary)" : "var(--color-brand-accent)";

  return (
    <figure className={`flex flex-col ${scale && !scale.liquidationInside ? "gap-32" : "gap-16"}`}>
      <div className="relative">
      <div className="relative" style={scale ? { marginRight: gutter } : undefined}>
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
          {readable ? <DimAfterPoint id={mask} touch={touch} width={WIDTH} height={HEIGHT} place={place} /> : null}
        </defs>
        <g mask={readable ? `url(#${mask})` : undefined}>
          <path d={area} fill={`url(#${gradient})`} />
          <path d={line} fill="none" stroke={colour} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
        </g>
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
      {readable ? (
        <span
          aria-hidden="true"
          data-dim={reading ? "on" : "off"}
          className="demo-chart-after pointer-events-none absolute rounded-full bg-text-primary"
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
          {/* The label of the reading sits at the top of the plot: an entry up there gives it the room. */}
          <span
            className={`absolute left-0 -translate-y-full bg-bg-canvas/80 pr-4 text-text-muted transition-opacity duration-120 ${reading && yOf(references.entry) < ENTRY_CLEAR ? "opacity-0" : ""}`}
            style={{ top: `${yOf(references.entry)}%` }}
          >
            Entry {price(references.entry)}
          </span>
          {scale.liquidationInside ? (
            <span className="absolute left-0 -translate-y-full bg-bg-canvas/80 pr-4" style={{ top: `${yOf(references.liquidation)}%`, color: liquidationColour }}>
              Liquidation {liquidationPrice(references.liquidation, references.direction)}
            </span>
          ) : !hasLiquidationPrice(references.liquidation) ? null : (
            <span className={`absolute left-0 whitespace-nowrap text-text-muted ${references.direction === "long" ? "top-full mt-2" : "bottom-full mb-2"}`}>
              {/* The distance is the live one, also while the series is held. */}
              {liveScale?.edgeLabel ?? scale.edgeLabel}
            </span>
          )}
        </div>
      ) : null}
      {readable ? (
        <div className="absolute inset-0" style={scale ? { right: gutter } : undefined}>
          <ChartPlot
            touch={touch}
            points={shown}
            range={range}
            now={now}
            place={place}
            withPrice={shared === undefined}
            onStart={() => setHeld({ shown, scale })}
          />
        </div>
      ) : null}
      </div>
      <div role="group" aria-label="Chart range" className="flex justify-center gap-8">
        {CHART_RANGES.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={option === range}
            onClick={() => {
              touch.end();
              setRange(option);
            }}
            className={`type-label-chip h-36 min-w-44 rounded-full px-8 ${option === range ? "demo-glass text-text-primary" : "text-text-secondary"}`}
          >
            {option}
          </button>
        ))}
      </div>
    </figure>
  );
}
