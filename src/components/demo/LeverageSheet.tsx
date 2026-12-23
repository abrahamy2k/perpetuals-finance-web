"use client";

import { MeterTrack, ReadingLayout, StateLine } from "./DistanceMeter";
import { openSheet } from "./Sheet";
import { sheetsChanged } from "./sheetStack";
import type { KeyboardEvent, PointerEvent, RefObject } from "react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Decimal } from "@/core/decimal";
import { DEMO_RULES } from "@/core/demoData";
import type { LeverageHaptic, LeverageReading } from "@/core/leverage";
import { leverageChips, leverageHaptic, leverageReadings } from "@/core/leverage";
import type { RiskState } from "@/core/risk";
import type { OrderTicket } from "@/core/ticket";
import type { TradingRules } from "@/core/types";
import { Glyph } from "./Glyph";
import type { DetentSource } from "./rulerEngine";
import { LEVERAGE_LAYOUT, cardHeight, sheetHeight } from "./leverageLayout";
import { reducedMotion, useReduceMotion } from "./motion";
import { FLICK_GAP_MS, RulerEngine } from "./rulerEngine";

/** Android Chrome vibrates; iOS Safari has no vibration API, so the haptics there are silent. */
const VIBRATION_MS: Record<LeverageHaptic, number> = { selection: 6, impactLight: 10, decrease: 18, increase: 14 };

export interface LeverageSheetProps {
  readonly open: boolean;
  readonly ticket: OrderTicket;
  readonly margin: Decimal;
  readonly rules?: TradingRules;
  /** The size line when it is not margin × leverage: a size typed on the ticket holds, and nothing typed reads $0.00. */
  readonly sizeLabel?: ((leverage: number) => string) | undefined;
  readonly onDone: (leverage: number) => void;
  /** Every detent, so the ticket behind the sheet updates live. */
  readonly onChange?: ((leverage: number) => void) | undefined;
  readonly onClose: () => void;
}

/**
 * The leverage sheet. It fits its content and grows upward by the reason line's 28 px in Caution and Danger,
 * so the ruler and the buttons never move; the reading card is the only warning.
 */
export function LeverageSheet({ open, ticket, margin, rules = DEMO_RULES, sizeLabel, onDone, onChange, onClose }: LeverageSheetProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  // Taken away with its screen, it does not close: it says that it has gone.
  useEffect(() => () => sheetsChanged(), []);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open) openSheet(element);
    if (!open && element.open) element.close();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="leverage-title"
      onClose={onClose}
      className="demo-dialog m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto bg-transparent p-0 text-text-primary"
    >
      {open ? (
        <LeveragePanel
          ticket={ticket}
          margin={margin}
          rules={rules}
          sizeLabel={sizeLabel}
          onChange={onChange}
          onDone={(leverage) => {
            onDone(leverage);
            dialog.current?.close();
          }}
          onClose={() => dialog.current?.close()}
        />
      ) : null}
    </dialog>
  );
}

/** The line box of the figure on a sheet. */
const FIGURE_HEIGHT = 40;

/** What the largest text adds to the sheet: to its bar, when the title goes under the button, and to the line of the figure. */
function useAdded(sheet: RefObject<HTMLElement | null>): { readonly bar: number; readonly line: number } {
  const [added, setAdded] = useState({ bar: 0, line: 0 });
  useLayoutEffect(() => {
    const parts = [sheet.current?.querySelector<HTMLElement>("header"), sheet.current?.querySelector<HTMLElement>("[data-reading-line]")] as const;
    const measure = () => {
      const bar = Math.max(0, (parts[0]?.offsetHeight ?? 0) - LEVERAGE_LAYOUT.toolbar);
      const line = Math.max(0, (parts[1]?.offsetHeight ?? 0) - FIGURE_HEIGHT);
      setAdded((now) => (now.bar === bar && now.line === line ? now : { bar, line }));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(measure);
    for (const part of parts) if (part) observer.observe(part);
    return () => observer.disconnect();
  }, [sheet]);
  return added;
}

function LeveragePanel({
  ticket,
  margin,
  rules,
  sizeLabel,
  onDone,
  onChange,
  onClose,
}: Omit<LeverageSheetProps, "open" | "rules"> & { readonly rules: TradingRules }) {
  const max = ticket.market.maxLeverage;
  const readings = useMemo(() => leverageReadings(ticket, margin, rules), [ticket, margin, rules]);
  const chips = useMemo(() => leverageChips(max), [max]);
  const reduceMotion = useReduceMotion();
  const initial = Math.min(Math.max(ticket.leverage, 1), max);
  const [leverage, setLeverage] = useState(initial);
  const [roll, setRoll] = useState<{ readonly key: number; readonly direction: 1 | -1 } | null>(null);
  const ruler = useRef<HTMLDivElement>(null);
  const engine = useRef<RulerEngine | null>(null);
  const previous = useRef({ leverage: initial, time: -Infinity });
  const userActed = useRef(false);
  const reading = readings[leverage - 1] ?? readings[0];
  const sheet = useRef<HTMLElement>(null);
  const added = useAdded(sheet);

  useEffect(() => {
    const root = ruler.current;
    if (!root) return;
    const instance = new RulerEngine(root, {
      max,
      initial,
      reduceMotion: reducedMotion(),
      onDetent: (next: number, source: DetentSource) => {
        const now = performance.now();
        const before = readings[previous.current.leverage - 1];
        const after = readings[next - 1];
        const gap = now - previous.current.time;
        // Only the leverage value rolls, and only at a readable detent rate. Everything else replaces.
        const rolls = source !== "glide" && gap >= FLICK_GAP_MS && !reducedMotion();
        setRoll(rolls ? { key: now, direction: next > previous.current.leverage ? 1 : -1 } : null);
        if (before && after && userActed.current && (source !== "glide" || before.state !== after.state)) {
          try {
            navigator.vibrate?.(VIBRATION_MS[leverageHaptic(before, after, max)]);
          } catch {
            // Vibration is a courtesy; a browser that refuses it changes nothing else.
          }
        }
        previous.current = { leverage: next, time: now };
        setLeverage(next);
        onChange?.(next);
      },
    });
    engine.current = instance;
    return () => instance.destroy();
    // The engine is built once per open sheet; the market and margin do not change while it is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    engine.current?.setReduceMotion(reduceMotion);
  }, [reduceMotion]);

  if (!reading) return null;

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    userActed.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    engine.current?.down(event.clientX, event.timeStamp);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const steps: Record<string, number> = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 5, PageDown: -5 };
    const step = steps[event.key];
    userActed.current = true;
    if (step !== undefined) engine.current?.nudge(step);
    else if (event.key === "Home") engine.current?.glideTo(1);
    else if (event.key === "End") engine.current?.glideTo(max);
    else return;
    event.preventDefault();
  }

  return (
    <div className="flex min-h-full flex-col justify-end" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <section
        className="demo-leverage demo-sheet demo-glass-card demo-leverage-grow mx-auto mb-8 flex w-[calc(100%-16px)] max-w-[386px] shrink-0 flex-col overflow-hidden rounded-[38px] px-16 pb-24"
        ref={sheet}
        style={{ height: sheetHeight(reading.state, added.line) + added.bar }}
      >
        <header className="relative flex h-64 shrink-0 items-center justify-center max-[240px]:h-auto max-[240px]:justify-start max-[240px]:pt-[66px]">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="demo-glass absolute top-[10px] left-0 flex size-44 items-center justify-center rounded-full text-icon-primary"
          >
            <Glyph icon="/app/icons/ui/x.svg" size={20} />
          </button>
          <h2 id="leverage-title" className="type-title-sheet">
            Leverage
          </h2>
        </header>

        <div className="flex shrink-0 flex-col pt-8">
          <ReadingCard dropped={added.line} reading={reading} reduceMotion={reduceMotion} />

          <div className="mt-16 flex h-64 flex-col items-center">
            <span className="demo-value-box block h-44 overflow-hidden">
              <span
                key={roll?.key ?? "still"}
                data-roll={roll ? (roll.direction === 1 ? "up" : "down") : undefined}
                className="demo-leverage-value block"
              >
                {leverage}X
              </span>
            </span>
            <span className="type-body-default text-text-secondary-strong">Size {sizeLabel ? sizeLabel(leverage) : reading.size}</span>
          </div>

          <div className="demo-ruler-focus -mx-16 mt-4">
            <div
              ref={ruler}
              role="slider"
              tabIndex={0}
              aria-label="Leverage"
              aria-valuemin={1}
              aria-valuemax={max}
              aria-valuenow={leverage}
              aria-valuetext={reading.valueText}
              onPointerDown={onPointerDown}
              onPointerMove={(event) => engine.current?.move(event.clientX, event.timeStamp)}
              onPointerUp={(event) => engine.current?.up(event.timeStamp)}
              onPointerCancel={(event) => engine.current?.up(event.timeStamp)}
              onKeyDown={onKeyDown}
              className="demo-ruler relative h-[132px] cursor-grab touch-none select-none active:cursor-grabbing"
            >
              <div className="demo-ruler-bars absolute inset-0" aria-hidden="true">
                {readings.map((r) => (
                  <span key={r.leverage} className="contents">
                    <i data-bar className="demo-ruler-bar" />
                    <span className="demo-ruler-label">{r.leverage}</span>
                  </span>
                ))}
                <i data-cap className="demo-ruler-cap" />
              </div>
              <i className="demo-ruler-needle" aria-hidden="true" />
            </div>
          </div>

          <div className="mt-16 flex h-44 gap-8">
            {chips.map((chip) => {
              const selected = chip.leverage === leverage;
              return (
                <button
                  key={chip.label}
                  type="button"
                  aria-pressed={selected}
                  aria-label={chip.accessibleName}
                  onClick={() => {
                    userActed.current = true;
                    engine.current?.glideTo(chip.leverage);
                  }}
                  className={`type-label-chip h-44 flex-1 rounded-full ${selected ? "bg-text-primary text-bg-canvas" : "demo-chip text-text-primary"}`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onDone(leverage)}
          className="type-brand-button mt-24 h-48 shrink-0 rounded-full bg-fill-primary text-text-primary shadow-[inset_0_0_0_1px_var(--color-border-glass)] hover:bg-fill-primary-pressed"
        >
          Done
        </button>
      </section>
    </div>
  );
}

/**
 * The reading card. At Safe it is the figure and the meter; with a warning the state line comes under them and the card
 * grows by it. The words swap at the midpoint of the 240 ms step and share one cross fade.
 */
function ReadingCard({ reading, dropped, reduceMotion }: { readonly reading: LeverageReading; readonly dropped: number; readonly reduceMotion: boolean }) {
  const [shown, setShown] = useState({ state: reading.state, label: reading.stateLabel });
  const [last, setLast] = useState<RiskState>(reading.state);
  const [swap, setSwap] = useState(0);
  if (reading.state !== last) {
    // A crossing starts the cross fade now; the new words arrive at its midpoint.
    setLast(reading.state);
    setSwap(swap + 1);
  }

  const { state, stateLabel: label } = reading;
  useEffect(() => {
    const timer = window.setTimeout(() => setShown({ state, label }), reduceMotion ? 0 : 120);
    return () => window.clearTimeout(timer);
  }, [state, label, reduceMotion]);

  const line = reduceMotion ? { state, label } : shown;
  return (
    <div className="demo-leverage-grow shrink-0 overflow-hidden rounded-[16px] bg-bg-raised p-16" style={{ height: cardHeight(state, dropped) }}>
      <ReadingLayout
        size="sheet"
        state={state}
        figure={reading.distance}
        liquidation={reading.liquidation}
        meter={<MeterTrack to={reading.meter} state={state} moves />}
        line={
          <div key={swap} className={`h-16 ${swap > 0 && !reduceMotion ? "demo-state-swap" : ""}`}>
            {line.state === "safe" ? null : <StateLine state={line.state}>{line.label}</StateLine>}
          </div>
        }
      />
    </div>
  );
}
