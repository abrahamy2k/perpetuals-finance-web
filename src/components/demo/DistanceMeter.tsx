import type { CSSProperties } from "react";
import { cautionThreshold } from "@/core/copy";
import { meterAxes } from "@/core/meterStyle";
import type { Decimal } from "@/core/decimal";
import { liquidationPrice, riskPercent } from "@/core/format";
import { riskWord } from "@/core/leverage";
import type { OpenTimeline } from "@/core/openMoment";
import type { RiskAssessment, RiskState } from "@/core/risk";
import { meterPosition } from "@/core/risk";
import type { Direction } from "@/core/types";
import { DangerGlyph } from "./Sheet";

/**
 * The Distance meter track: the line at the left, ticks at 2% and 5%, the fill and the
 * marker at the distance, over 0 to 20% of the mark. Optional: the entry tick (an open position) and a
 * hollow marker where the position was before an edit (Add margin).
 */
export function MeterTrack({
  distance,
  state,
  entryGap,
  before,
  beforeState,
  born,
}: {
  readonly distance: Decimal;
  readonly state: RiskState;
  readonly entryGap?: Decimal | undefined;
  readonly before?: Decimal | undefined;
  /** The before marker takes Danger's colour only when the position was in Danger; Caution has no colour. */
  readonly beforeState?: RiskState | undefined;
  /**
   * The position has just opened: the fill and the marker travel to the distance once, on this timeline, and the
   * ticks they pass answer. The scale (track, ticks, liquidation line) is still from the first frame.
   */
  readonly born?: OpenTimeline | undefined;
}) {
  const danger = state === "danger";
  const at = (gap: Decimal) => meterPosition(gap).fraction.toNumber();
  const fraction = at(distance);
  const passed = (threshold: "2" | "5") => born?.crossings.find((crossing) => crossing.threshold === threshold)?.atMs;
  const timeline = born
    ? ({
        "--open-to": born.to,
        "--open-delay": `${born.delayMs}ms`,
        "--open-draw": `${born.drawMs}ms`,
        "--open-land": `${born.landAtMs}ms`,
        "--open-tick-2": `${passed("2") ?? 0}ms`,
        "--open-tick-5": `${passed("5") ?? 0}ms`,
      } as CSSProperties)
    : undefined;
  return (
    <div className={`relative h-20 ${born ? "demo-meter-born" : ""}`} style={timeline} aria-hidden="true">
      <i className="absolute inset-x-0 top-[9.5px] h-px bg-risk-track" />
      <i data-meter={passed("2") === undefined ? undefined : "tick-2"} className="absolute top-[7px] left-[10%] h-6 w-px bg-risk-tick" />
      <i data-meter={passed("5") === undefined ? undefined : "tick-5"} className="absolute top-[7px] left-[25%] h-6 w-px bg-risk-tick" />
      <i
        data-meter="fill"
        className="absolute top-[9.5px] right-0 left-[2px] h-px origin-left"
        style={{ transform: `scaleX(${fraction})`, backgroundColor: danger ? "var(--color-risk-danger)" : "var(--color-text-secondary)" }}
      />
      {entryGap ? (
        <i data-meter="entry" className="absolute top-[4px] h-12 w-px bg-text-secondary" style={{ left: `calc(2px + (100% - 2px) * ${at(entryGap)})` }} />
      ) : null}
      <i className={`absolute left-0 w-[2px] bg-text-primary ${danger ? "top-0 h-20" : "top-[3px] h-[14px]"}`} />
      {before ? (
        <i
          className={`absolute top-[6px] -ml-[4px] size-8 rounded-full border-[1.5px] bg-bg-raised ${beforeState === "danger" ? "border-risk-danger" : "border-text-secondary"}`}
          data-before-state={beforeState}
          style={{ left: `calc(2px + (100% - 2px) * ${at(before)})` }}
        />
      ) : null}
      <i
        data-meter="marker"
        className="absolute top-[7px] -ml-[3px] size-6 rounded-full bg-text-primary shadow-[0_0_0_2px_var(--color-bg-raised)]"
        style={{ left: `calc(2px + (100% - 2px) * ${fraction})` }}
      />
    </div>
  );
}

/**
 * The full reading of a position's distance: the figure at its state's width, the state, the meter and the
 * liquidation price. Position detail's card holds it, and the result of an order shows it first, drawn once
 * (`born`). It is one object in both places, so it can travel from one to the other.
 */
export function DistanceReading({
  distance,
  assessment,
  liquidation,
  direction,
  entryGap,
  reason,
  born,
}: {
  readonly distance: Decimal;
  readonly assessment: RiskAssessment;
  readonly liquidation: Decimal;
  readonly direction: Direction;
  readonly entryGap?: Decimal | undefined;
  /** Danger's reason line. Caution states its threshold in the label. */
  readonly reason?: string | undefined;
  readonly born?: OpenTimeline | undefined;
}) {
  const state = assessment.state;
  const land = born ? ({ "--open-land": `${born.landAtMs}ms`, "--open-follow": `${born.followAtMs}ms` } as CSSProperties) : undefined;
  return (
    <div data-distance-reading className="flex flex-col gap-8" style={land}>
      <p className={`flex items-baseline gap-8 ${born ? "demo-open-land" : ""}`}>
        <span className="demo-distance-figure text-[44px] leading-[52px] text-text-primary" style={{ fontVariationSettings: meterAxes(state) }}>
          {riskPercent(distance)}
        </span>
        <span className="type-body-default text-text-secondary">to liquidation</span>
      </p>
      <div className={born ? "demo-open-follow" : undefined}>
        <StateWord state={state} threshold={cautionThreshold(assessment)} />
      </div>
      {reason ? <p className={`type-wide-caption text-text-secondary ${born ? "demo-open-follow" : ""}`}>{reason}</p> : null}
      <MeterTrack distance={distance} state={state} entryGap={entryGap} born={born} />
      <p className="type-wide-caption text-text-secondary">Liquidation at {liquidationPrice(liquidation, direction)}</p>
    </div>
  );
}

/** Caution's threshold when the distance floor set it: a new position on the ticket, and most rows. */
export const DISTANCE_THRESHOLD = "under 5% to liquidation";

/**
 * The state word, with the triangle and heat colour only for Danger. Caution is the grey word with its
 * threshold, always: "Caution · under 5% to liquidation", in the same grey.
 */
export function StateWord({
  state,
  threshold = DISTANCE_THRESHOLD,
  uniform = false,
}: {
  readonly state: RiskState;
  readonly threshold?: string;
  /** One style for the whole label (DistanceMeter stacked layout, Add margin preview). */
  readonly uniform?: boolean;
}) {
  const danger = state === "danger";
  return (
    <span className={`type-body-strong flex flex-wrap items-center gap-x-6 ${danger ? "text-risk-danger" : "text-text-secondary"}`}>
      {danger ? <DangerGlyph /> : null}
      {riskWord(state)}
      {state === "caution" ? <span className={uniform ? undefined : "type-body-default"}>· {threshold}</span> : null}
    </span>
  );
}

/** Figure, state, track and liquidation price on an opaque raised card (Distance meter Full). */
export function DistanceCard({
  distance,
  state,
  liquidation,
  direction,
  header,
  entryGap,
  reason,
}: {
  readonly distance: Decimal;
  readonly state: RiskState;
  readonly liquidation: Decimal;
  readonly direction: Direction;
  readonly header?: { readonly label: string; readonly value: string } | undefined;
  readonly entryGap?: Decimal | undefined;
  readonly reason?: string | undefined;
}) {
  return (
    <div className="flex flex-col gap-8 rounded-[16px] bg-bg-raised px-16 py-12">
      {header ? (
        <div className="flex items-center justify-between">
          <span className="type-wide-label text-text-secondary">{header.label}</span>
          <span className="type-wide-label text-text-primary">{header.value}</span>
        </div>
      ) : null}
      <div className="flex items-center justify-between">
        <StateWord state={state} />
        <span className="flex items-baseline gap-8">
          <MeterFigure distance={distance} state={state} align="right" />
          <span className="type-body-default text-text-secondary">to liquidation</span>
        </span>
      </div>
      <MeterTrack distance={distance} state={state} entryGap={entryGap} />
      <p className="type-body-default text-text-secondary">Liquidation at {liquidationPrice(liquidation, direction)}</p>
      {reason ? <p className="type-body-default text-text-secondary">{reason}</p> : null}
    </div>
  );
}

/**
 * The Distance meter figure: its width and weight follow the state on every meter
 * surface, stepped on `duration/step`. It sits in a fixed slot, so the phrase beside it never moves.
 */
export function MeterFigure({
  distance,
  state,
  align = "left",
  slot = true,
}: {
  readonly distance: Decimal;
  readonly state: RiskState;
  readonly align?: "left" | "right";
  /** The fixed slot keeps the phrase beside it still; the stacked card (Add margin) lets the phrase follow the figure. */
  readonly slot?: boolean;
}) {
  return (
    <span className={`inline-block shrink-0 overflow-visible whitespace-nowrap ${slot ? "w-[69px]" : ""} ${align === "right" ? "text-right" : "text-left"}`}>
      <span data-meter-state={state} className="demo-distance-figure text-[20px] leading-[24px]" style={{ fontVariationSettings: meterAxes(state) }}>
        {riskPercent(distance)}
      </span>
    </span>
  );
}
