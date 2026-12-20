"use client";

import type { KeyboardEvent, PointerEvent } from "react";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Decimal } from "@/core/decimal";
import { DEMO_RULES } from "@/core/demoData";
import type { LeverageHaptic, LeverageReading } from "@/core/leverage";
import { leverageChips, leverageHaptic, leverageReadings, riskWord } from "@/core/leverage";
import type { RiskState } from "@/core/risk";
import type { OrderTicket } from "@/core/ticket";
import type { TradingRules } from "@/core/types";
import { Glyph } from "./Glyph";
import type { DetentSource } from "./rulerEngine";
import { cardHeight, sheetHeight } from "./leverageLayout";
import { FLICK_GAP_MS, RulerEngine } from "./rulerEngine";

/** Android Chrome vibrates; iOS Safari has no vibration API, so the haptics there are silent. */
const VIBRATION_MS: Record<LeverageHaptic, number> = { selection: 6, impactLight: 10, decrease: 18, increase: 14 };

const REDUCE_MOTION = "(prefers-reduced-motion: reduce)";

/** Reduce Motion from the system, or from the embedding page through `data-motion="reduce"` on the shell. */
function reducedMotion(): boolean {
  return window.matchMedia(REDUCE_MOTION).matches || document.querySelector('[data-motion="reduce"]') !== null;
}

function subscribeReduceMotion(onChange: () => void): () => void {
  const query = window.matchMedia(REDUCE_MOTION);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function useReduceMotion(): boolean {
  return useSyncExternalStore(subscribeReduceMotion, reducedMotion, () => false);
}

export interface LeverageSheetProps {
  readonly open: boolean;
  readonly ticket: OrderTicket;
  readonly margin: Decimal;
  readonly rules?: TradingRules;
  /** The size line when it is not margin × leverage: a size typed on the ticket holds, and nothing typed reads $0.00. */
  readonly sizeLabel?: ((leverage: number) => string) | undefined;
  readonly onDone: (leverage: number) => void;
  /** Every detent, so the ticket behind the sheet updates live (motion.md §12). */
  readonly onChange?: ((leverage: number) => void) | undefined;
  readonly onClose: () => void;
}

/**
 * T2, Abraham's leverage sheet (design-system.md §14.4 and §14.5, motion.md §12 rev 5.5). One
 * fitted height, 588 px, in every state; the reading card is the only warning.
 */
export function LeverageSheet({ open, ticket, margin, rules = DEMO_RULES, sizeLabel, onDone, onChange, onClose }: LeverageSheetProps) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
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
        style={{ height: sheetHeight(reading.state) }}
      >
        <header className="relative flex h-64 shrink-0 items-center justify-center">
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
          <ReadingCard reading={reading} reduceMotion={reduceMotion} />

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
            className="demo-ruler relative -mx-16 mt-4 h-[132px] cursor-grab touch-none select-none active:cursor-grabbing"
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

/** Distance figure width and weight by state (Distance/Full styles): Safe 125/400, Caution 106/520, Danger 88/680. */
const FIGURE_AXES: Record<RiskState, string> = {
  safe: '"wdth" 125, "wght" 400',
  caution: '"wdth" 106, "wght" 520',
  danger: '"wdth" 88, "wght" 680',
};

/**
 * The reading card: state word, distance, meter, liquidation price and the reason line. The word,
 * the Danger triangle and the reason are one unit: they swap together at the midpoint of the 240 ms
 * step and share one cross fade, so the card never pairs one state's word with another's reason.
 */
function ReadingCard({ reading, reduceMotion }: { readonly reading: LeverageReading; readonly reduceMotion: boolean }) {
  const [shown, setShown] = useState<RiskState>(reading.state);
  const [last, setLast] = useState<RiskState>(reading.state);
  const [swap, setSwap] = useState(0);
  if (reading.state !== last) {
    // A crossing starts the cross fade now; the new word and reason arrive at its midpoint.
    setLast(reading.state);
    setSwap(swap + 1);
  }

  useEffect(() => {
    if (reading.state === shown) return;
    const timer = window.setTimeout(() => setShown(reading.state), reduceMotion ? 0 : 120);
    return () => window.clearTimeout(timer);
  }, [reading.state, shown, reduceMotion]);

  const state = reduceMotion ? reading.state : shown;
  const danger = state === "danger";
  const reason = state === "safe" ? "" : state === "caution" ? "Under 5% from liquidation." : "Under 2% from liquidation.";

  return (
    <div className="demo-leverage-grow shrink-0 overflow-hidden rounded-[16px] bg-bg-raised px-16 py-12" style={{ height: cardHeight(reading.state) }}>
      <div className="flex h-24 items-center justify-between">
        <span key={`word-${swap}`} className={`${swap > 0 && !reduceMotion ? "demo-state-swap " : ""}flex items-center gap-6 type-body-strong ${danger ? "text-[var(--color-risk-danger)]" : "text-text-secondary"}`}>
          {danger ? <DangerTriangle /> : null}
          {riskWord(state)}
        </span>
        <span className="flex items-baseline gap-8">
          <span className="inline-block w-[69px] overflow-hidden text-right">
            <span
              className="demo-distance-figure text-[20px] leading-[24px] whitespace-nowrap"
              style={{ fontVariationSettings: FIGURE_AXES[reading.state] }}
            >
              {reading.distance}
            </span>
          </span>
          <span className="type-body-default text-text-secondary">to liquidation</span>
        </span>
      </div>
      <div className="relative mt-8 mb-4 h-20" aria-hidden="true">
        <i className="absolute inset-x-0 top-[9.5px] h-px bg-risk-track" />
        <i className="absolute top-[7px] left-[10%] h-6 w-px bg-risk-tick" />
        <i className="absolute top-[7px] left-[25%] h-6 w-px bg-risk-tick" />
        <i
          className="demo-meter-fill absolute top-[9.5px] right-0 left-[2px] h-px origin-left"
          style={{ transform: `scaleX(${reading.meter})`, backgroundColor: danger ? "var(--color-risk-danger)" : "var(--color-text-secondary)" }}
        />
        <i className={`absolute left-0 w-[2px] bg-text-primary ${danger ? "top-0 h-20" : "top-[3px] h-[14px]"}`} />
        <i
          className="demo-meter-dot absolute top-[7px] -ml-[3px] size-6 rounded-full bg-text-primary shadow-[0_0_0_2px_var(--color-bg-raised)]"
          style={{ left: `calc(2px + (100% - 2px) * ${reading.meter})` }}
        />
      </div>
      <p className="type-body-default mt-4 text-text-secondary">Liquidation at {reading.liquidation}</p>
      <p key={`reason-${swap}`} className={`${swap > 0 && !reduceMotion ? "demo-state-swap " : ""}type-body-default mt-8 min-h-20 text-text-secondary`}>
        {reason}
      </p>
    </div>
  );
}

function DangerTriangle() {
  return (
    <svg viewBox="0 0 16 16" width={16} height={16} aria-hidden="true">
      <path d="M8 1.6l7 12.4H1z" fill="var(--color-risk-danger)" />
      <path d="M8 6v4" stroke="var(--color-bg-canvas)" strokeWidth={1.6} strokeLinecap="round" />
      <circle cx={8} cy={12} r={0.9} fill="var(--color-bg-canvas)" />
    </svg>
  );
}
