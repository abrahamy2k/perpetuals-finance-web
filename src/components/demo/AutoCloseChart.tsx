"use client";

import { hasLiquidationPrice } from "@/core/copy";
import type { KeyboardEvent, PointerEvent } from "react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { AutoCloseSide } from "@/core/autoCloseDrag";
import { NO_STOP_FITS, RETURN_STEP, dragRange, dragTo, nextStep, priceAtStep, restStep, topStep } from "@/core/autoCloseDrag";
import type { AutoCloseBasis } from "@/core/autoCloseForm";
import { resultAt, returnForPrice, returnText } from "@/core/autoCloseForm";
import type { Decimal } from "@/core/decimal";
import { rounded } from "@/core/decimal";
import { liquidationPrice, price } from "@/core/format";
import type { PricePoint } from "./priceHistory";

/** The plot, in CSS px. With the line for the reason under it, it is as tall as the chips and the keypad. */
const PLOT = 220;
/** Room past the highest return for the whole grip, and past liquidation for its label, as returns. */
const MARGIN = 0.15;
const LABEL_MARGIN = 0.22;
/** The strip at the right the finger holds the lines by, and how far from a line it still takes it. */
const GRIPS = 72;
const REACH = 28;
/** A line of words, in px. */
const WORDS = 16;
type Words = AutoCloseSide | "entry" | "liquidation";
const NAMES: readonly Words[] = ["takeProfit", "stopLoss", "entry", "liquidation"];
interface Standing {
  readonly lines: 1 | 2;
  /** Without the amount. */
  readonly short: boolean;
  readonly hidden: boolean;
}
const PLAIN: Standing = { lines: 1, short: false, hidden: false };
const ONE_LINE: Record<Words, Standing> = { takeProfit: PLAIN, stopLoss: PLAIN, entry: PLAIN, liquidation: PLAIN };
/** Between the centres of the two grips at the least, so neither covers the other. */
const APART = 28;
/** From the edge of the plot to the inner side of a grip. */
const GRIP_ROOM = 52;
/** Half a grip: none goes past the edge of the plot. */
const HALF_GRIP = 12;
const STEP = RETURN_STEP.toNumber();

const SIDES: readonly AutoCloseSide[] = ["takeProfit", "stopLoss"];
const NAME = { takeProfit: "Take profit", stopLoss: "Stop loss" } as const;

/** The returns at the top and at the bottom of the plot of a long; a short is the other way up, as its price is. */
interface Scale {
  readonly best: number;
  readonly worst: number;
}

interface Drag {
  readonly side: AutoCloseSide;
  readonly pointer: number;
  /** From the finger to the line when it was taken: the line never jumps to the finger. */
  readonly offset: number;
  /** The step the line was nearest to when it was taken: until the finger reaches another one, nothing changes. */
  readonly from: number;
  readonly moving: boolean;
}

/**
 * Take profit and stop loss as two lines over the day's price, moved by hand. The scale is still: it runs from
 * liquidation to +100% on the margin, and a take profit typed past its top waits at the edge. A line rests on round
 * returns (5% steps); it stops at the current price and at liquidation, and says why. Nothing is sent from here: Set does that.
 */
export function AutoCloseChart({
  basis,
  values,
  refused,
  points,
  danger,
  disabled,
  onMove,
}: {
  readonly basis: AutoCloseBasis;
  readonly values: Readonly<Record<AutoCloseSide, Decimal | undefined>>;
  /** The price of now has gone past this line, or it was typed where it cannot be: its field says why. */
  readonly refused: Readonly<Record<AutoCloseSide, boolean>>;
  readonly points: readonly PricePoint[];
  readonly danger: boolean;
  readonly disabled: boolean;
  readonly onMove: (side: AutoCloseSide, price: Decimal) => void;
}) {
  const plot = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | undefined>(undefined);
  /** While a line is held the scale does not move, even if the price or the other line would ask for another one. */
  const [held, setHeld] = useState<{ readonly side: AutoCloseSide; readonly scale: Scale } | undefined>(undefined);
  /** What was asked of a line last, as a return: why it stopped is worked out at the price of now. */
  const [asked, setAsked] = useState<{ readonly side: AutoCloseSide; readonly target: number } | undefined>(undefined);
  // Prices went stale under the finger: the line stays where it is, and the finger must take it again.
  if (disabled && held) setHeld(undefined);
  useEffect(() => {
    if (disabled) drag.current = undefined;
  }, [disabled]);

  const long = basis.direction === "long";
  const entry = basis.entryPrice ?? basis.referencePrice;
  const ranges = { takeProfit: dragRange("takeProfit", basis), stopLoss: dragRange("stopLoss", basis) };
  const askedRange = asked && ranges[asked.side];
  const stop = asked && askedRange && !refused[asked.side] ? dragTo(asked.side, asked.target, basis, askedRange) : undefined;

  const { best, worst } = held?.scale ?? {
    best: topStep(basis) * STEP + MARGIN,
    worst: returnForPrice(basis.liquidationPrice, basis).toNumber() - LABEL_MARGIN,
  };
  const share = (ret: number) => (long ? (best - ret) / (best - worst) : (ret - worst) / (best - worst));
  const yOf = (value: Decimal) => Math.min(1, Math.max(0, share(returnForPrice(value, basis).toNumber()))) * PLOT;
  const returnAt = (y: number) => (long ? best - (y / PLOT) * (best - worst) : worst + (y / PLOT) * (best - worst));

  // A return is a straight line in the price, so the day needs one slope and not a decimal for each point.
  const entryNumber = entry.toNumber();
  const slope = returnForPrice(entry.times("1.1"), basis).toNumber() / (entryNumber * 0.1);
  const series = useMemo(() => {
    const first = points[0]?.t ?? 0;
    const span = (points.at(-1)?.t ?? 1) - first || 1;
    return points.map((point) => ({ x: ((point.t - first) / span) * 100, ret: (point.p - entryNumber) * slope }));
  }, [points, entryNumber, slope]);
  const path = series.length > 1 ? `M${series.map((point) => `${point.x.toFixed(2)},${(share(point.ret) * PLOT).toFixed(2)}`).join("L")}` : "";

  /** Where a line is drawn: its price, or where it waits until it is set. */
  const placeOf = (side: AutoCloseSide): Decimal | undefined => {
    const range = ranges[side];
    return values[side] ?? (range && priceAtStep(restStep(side, range), basis));
  };

  /** Where the grips stand: on their lines, whole inside the plot, and when these are close, both move apart. The lines stay on their price. */
  const gripsOf = (): Partial<Record<AutoCloseSide, number>> => {
    const [first, second] = SIDES.flatMap((side) => {
      const value = ranges[side] && placeOf(side);
      return value ? [{ side, y: Math.min(PLOT - HALF_GRIP, Math.max(HALF_GRIP, yOf(value))) }] : [];
    }).toSorted((a, b) => a.y - b.y || ((a.side === "takeProfit") === long ? -1 : 1));
    if (!first) return {};
    if (!second || second.y - first.y >= APART) return { [first.side]: first.y, ...(second ? { [second.side]: second.y } : {}) };
    const middle = Math.min(PLOT - HALF_GRIP - APART / 2, Math.max(HALF_GRIP + APART / 2, (first.y + second.y) / 2));
    return { [first.side]: middle - APART / 2, [second.side]: middle + APART / 2 };
  };
  const grips = gripsOf();

  const isPastTop = (value: Decimal | undefined) => value !== undefined && returnForPrice(value, basis).toNumber() > topStep(basis) * STEP;

  const ask = (side: AutoCloseSide, target: number) => {
    const range = ranges[side];
    if (!range) return;
    setAsked({ side, target });
    const next = priceAtStep(dragTo(side, target, basis, range).step, basis);
    if (!values[side]?.equals(next)) onMove(side, next);
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const box = plot.current?.getBoundingClientRect();
    if (disabled || drag.current || !box || event.button !== 0) return;
    const y = event.clientY - box.top;
    // The nearest grip, so two that are close never fight over the finger.
    const near = SIDES.flatMap((side) => {
      const value = placeOf(side);
      return value && ranges[side] ? [{ side, at: yOf(value), grip: grips[side] ?? yOf(value) }] : [];
    }).toSorted((a, b) => Math.abs(a.grip - y) - Math.abs(b.grip - y))[0];
    if (!near || Math.abs(near.grip - y) > REACH) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    drag.current = { side: near.side, pointer: event.pointerId, offset: near.at - y, from: Math.round(returnAt(near.at) / STEP), moving: false };
    setHeld({ side: near.side, scale: { best, worst } });
    setAsked(undefined);
  };
  const onPointerMove = (event: PointerEvent) => {
    const box = plot.current?.getBoundingClientRect();
    const current = drag.current;
    if (!current || !box || current.pointer !== event.pointerId) return;
    const target = returnAt(event.clientY - box.top + current.offset);
    const step = Math.round(target / STEP);
    // A typed price stays as it was typed until the finger reaches another step; one past the scale, until it is on it.
    if (!current.moving && (step === current.from || (step > topStep(basis) && isPastTop(values[current.side])))) return;
    drag.current = { ...current, moving: true };
    ask(current.side, target);
  };
  // Lifted or taken by the system: the line stays on the step it rests on.
  const release = (event: PointerEvent) => {
    if (drag.current?.pointer !== event.pointerId) return;
    drag.current = undefined;
    setHeld(undefined);
  };

  const onKeyDown = (side: AutoCloseSide, event: KeyboardEvent) => {
    const range = ranges[side];
    if (!range || disabled) return;
    const value = values[side];
    const rest = restStep(side, range);
    const from = value ?? priceAtStep(rest, basis);
    // Up is the higher return, on a short too: the value that is read goes up.
    const steps: Partial<Record<string, () => number>> = {
      ArrowUp: () => nextStep(from, 1, basis, range),
      ArrowRight: () => nextStep(from, 1, basis, range),
      ArrowDown: () => nextStep(from, -1, basis, range),
      ArrowLeft: () => nextStep(from, -1, basis, range),
      PageUp: () => nextStep(from, 1, basis, range) + 4,
      PageDown: () => nextStep(from, -1, basis, range) - 4,
      Home: () => range.low,
      End: () => range.high,
    };
    const to = steps[event.key];
    if (!to) return;
    event.preventDefault();
    const edge = event.key === "Home" || event.key === "End";
    // The first key takes an unset line where it waits.
    ask(side, (value || edge ? to() : rest) * STEP);
  };

  const entryY = yOf(entry);
  const liquidationY = yOf(basis.liquidationPrice);
  const markY = yOf(basis.referencePrice);

  // How the words stand, measured: all of them on one line, the name alone, or the name in two, so none is ever cut.
  const [words, setWords] = useState(ONE_LINE);
  const height = (name: Words) => words[name].lines * WORDS;
  /** The words of a line are away from the entry; at the edges of the plot, on the side with room. */
  const isAbove = (side: AutoCloseSide, y: number) => {
    const room = height(side) + 12;
    return (side === "takeProfit") === long ? y > room && (long || y > liquidationY + room - 4) : long ? y > liquidationY - room + 4 : y > PLOT - room;
  };
  const beside = (y: number, above: boolean, name: Words) => {
    const top = y - 2 - height(name);
    return above ? (top < 0 ? y + 2 : top) : y + 2 + height(name) > PLOT ? top : y + 2;
  };
  const entryTop = beside(entryY, markY > entryY, "entry");
  const liquidationTop = beside(liquidationY, !long, "liquidation");

  useLayoutEffect(() => {
    const element = plot.current;
    if (!element) return undefined;
    const part = (name: string) => element.querySelector<HTMLElement>(`[data-words="${name}"]`);
    const measure = () => {
      const room = element.clientWidth - GRIPS - 8;
      const next = { ...ONE_LINE };
      const lines = SIDES.flatMap((side) => {
        const box = part(side);
        const at = placeOf(side);
        if (!box || !at) return [];
        const name = part(`${side}-name`)?.offsetWidth ?? 0;
        const amount = part(`${side}-amount`)?.offsetWidth ?? 0;
        next[side] = { lines: name + 6 > room ? 2 : 1, short: name + amount + 12 > room, hidden: false };
        const y = yOf(at);
        const tall = next[side].lines * WORDS;
        return [{ top: isAbove(side, y) ? y - 3 - tall : y + 3, tall, left: element.clientWidth - GRIPS - box.offsetWidth }];
      });
      for (const [name, top] of [["entry", entryTop], ["liquidation", liquidationTop]] as const) {
        const box = part(name);
        if (!box) continue;
        // Where the words of a reference would run into those of a line that is moved, or into a grip, they go and their line stays.
        const right = box.offsetLeft + box.offsetWidth;
        const hidden =
          lines.some((line) => line.top <= top + height(name) && line.top + line.tall >= top && right >= line.left) ||
          SIDES.some((side) => {
            const grip = grips[side];
            return grip !== undefined && grip - HALF_GRIP <= top + height(name) && grip + HALF_GRIP >= top && right >= element.clientWidth - GRIP_ROOM;
          });
        next[name] = { lines: box.offsetHeight > WORDS * 1.5 ? 2 : 1, short: false, hidden };
      }
      setWords((now) => (NAMES.every((name) => now[name].lines === next[name].lines && now[name].short === next[name].short && now[name].hidden === next[name].hidden) ? now : next));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  });

  return (
    <div className="flex h-[264px] flex-col gap-8">
      <div ref={plot} data-auto-plot className="relative overflow-clip rounded-[16px] bg-bg-raised" style={{ height: PLOT }}>
        <svg viewBox={`0 0 100 ${PLOT}`} preserveAspectRatio="none" aria-hidden="true" className="absolute inset-y-0 left-0 h-full" style={{ width: `calc(100% - ${GRIPS}px)` }}>
          <path d={path} fill="none" stroke="var(--color-brand-accent)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
        </svg>
        <span
          aria-hidden="true"
          className={`absolute size-6 -translate-1/2 rounded-full bg-text-primary ${stop?.against === "current" ? "ring-4 ring-text-muted" : ""}`}
          style={{ left: `calc(100% - ${GRIPS}px)`, top: markY }}
        />

        {/* The references. The one a line runs into lights while more is asked of it. */}
        <div aria-hidden="true">
          <i className="absolute inset-x-0 border-t border-dashed border-text-primary opacity-60" style={{ top: entryY }} />
          <i
            className={`demo-auto-reference absolute inset-x-0 h-px ${danger ? "bg-risk-danger" : "bg-text-primary"} ${stop?.against === "liquidation" ? "opacity-100" : "opacity-60"}`}
            style={{ top: liquidationY }}
          />
        </div>

        {SIDES.map((side) => {
          const range = ranges[side];
          const at = placeOf(side);
          if (!at) return null;
          const set = values[side] !== undefined;
          const y = yOf(at);
          const above = isAbove(side, y);
          const ret = rounded(returnForPrice(at, basis), 4);
          const now = Math.round(ret.toNumber() * 100);
          const result = refused[side] ? undefined : resultAt(at, basis);
          return (
            <div key={side} className="absolute inset-x-0 top-0 h-0">
              <div data-auto-line={side} className="demo-auto-line absolute inset-x-0 top-0 h-0" style={{ transform: `translateY(${y}px)` }}>
                {set ? <i className={`absolute right-0 left-0 -mt-[0.5px] h-px bg-text-primary ${refused[side] ? "opacity-60" : ""}`} /> : null}
                <span
                  aria-hidden="true"
                  data-words={side}
                  className={`type-wide-caption absolute right-[72px] flex gap-6 bg-bg-raised/90 pl-6 tabular-nums ${above ? "bottom-3" : "top-3"} ${set && !refused[side] ? "text-text-primary" : "text-text-secondary"}`}
                >
                  <span className={words[side].lines === 2 ? "w-min text-right" : "whitespace-nowrap"}>{NAME[side]}</span>
                  {set && result ? (
                    <span data-words={`${side}-amount`} className={`whitespace-nowrap ${words[side].short ? "invisible absolute" : ""}`}>
                      {result.replace(" before fees", "")}
                    </span>
                  ) : null}
                  <span data-words={`${side}-name`} className="invisible absolute whitespace-nowrap">
                    {NAME[side]}
                  </span>
                </span>
                {range ? (
                  <span
                    role="slider"
                    tabIndex={0}
                    aria-orientation="vertical"
                    aria-disabled={disabled || undefined}
                    aria-label={`${NAME[side]} line`}
                    aria-valuemin={Math.min(now, range.low * 5)}
                    aria-valuemax={Math.max(now, range.high * 5)}
                    aria-valuenow={now}
                    aria-valuetext={set ? `${price(at)}, ${returnText(ret)}${result ? `, ${result}` : ""}` : "Not set"}
                    onKeyDown={(event) => onKeyDown(side, event)}
                    data-held={held?.side === side ? "" : undefined}
                    style={{ top: (grips[side] ?? y) - y }}
                    className={`demo-auto-grip absolute right-12 flex h-24 w-40 -translate-y-1/2 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-accent ${set ? "bg-text-primary" : "border border-text-secondary bg-bg-raised"} ${disabled ? "opacity-40" : ""}`}
                  >
                    <i aria-hidden="true" className={`h-px w-12 shadow-[0_-3px_0_currentColor,0_3px_0_currentColor] ${set ? "bg-bg-canvas text-bg-canvas" : "bg-text-secondary text-text-secondary"}`} />
                  </span>
                ) : null}
              </div>
            </div>
          );
        })}
        {/* Over the lines, on the ground's own colour: a line that passes a label goes behind it. */}
        <div aria-hidden="true" className="type-wide-caption tabular-nums">
          <span
            data-words="entry"
            className={`absolute left-12 bg-bg-raised pr-4 text-text-secondary transition-opacity duration-120 ${words.entry.hidden ? "opacity-0" : ""}`}
            style={{ top: entryTop }}
          >
            Entry {price(entry)}
          </span>
          {hasLiquidationPrice(basis.liquidationPrice) ? (
            <span
              data-words="liquidation"
              className={`absolute left-12 bg-bg-raised pr-4 transition-opacity duration-120 ${words.liquidation.hidden ? "opacity-0" : ""} ${danger ? "text-risk-danger" : stop?.against === "liquidation" ? "text-text-primary" : "text-text-secondary"}`}
              style={{ top: liquidationTop }}
            >
              Liquidation {liquidationPrice(basis.liquidationPrice, basis.direction)}
            </span>
          ) : null}
        </div>
        {/* The finger takes a line anywhere on this strip, near the line: a wider target than the grip that is drawn. */}
        <div
          aria-hidden="true"
          data-grips
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={release}
          onPointerCancel={release}
          onLostPointerCapture={release}
          className={`absolute inset-y-0 right-0 touch-none select-none ${disabled ? "" : "cursor-ns-resize"}`}
          style={{ width: GRIPS }}
        />
      </div>
      {/* A fixed height: the reason comes and goes, and nothing moves under the finger. */}
      <p aria-live="polite" data-auto-reason className="type-wide-caption h-36 text-text-secondary">
        {stop?.reason ?? (ranges.stopLoss ? "" : NO_STOP_FITS)}
      </p>
    </div>
  );
}
