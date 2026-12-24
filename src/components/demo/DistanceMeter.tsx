import type { CSSProperties, ReactNode } from "react";
import { distanceText, hasLiquidationPrice, meterStateLabel, readingSentence } from "@/core/copy";
import type { Decimal } from "@/core/decimal";
import { liquidationPrice } from "@/core/format";
import { meterAxes } from "@/core/meterStyle";
import type { OpenTimeline } from "@/core/openMoment";
import type { RiskAssessment, RiskState } from "@/core/risk";
import { meterPosition } from "@/core/risk";
import type { Direction } from "@/core/types";
import { DangerGlyph } from "./Sheet";

/** Where a distance falls on the scale, 0 to 1 over 0 to 20% of the price. */
const at = (gap: Decimal) => meterPosition(gap).fraction.toNumber();
/** The same, from the liquidation line, which is 2 px wide. */
const left = (fraction: number) => `calc(2px + (100% - 2px) * ${fraction})`;

/**
 * The Distance meter track: the liquidation line at the left for a long and for a short, since it measures distance and
 * not price; ticks at 2% and 5%, the fill and the marker at the distance, over 0 to 20%. Optional: the entry tick (an
 * open position) and a hollow marker where the position was before an edit (Add margin).
 */
export function MeterTrack({
  to,
  state,
  entry,
  before,
  beforeState,
  moves = false,
  born,
}: {
  /** The marker, 0 to 1. */
  readonly to: number;
  readonly state: RiskState;
  readonly entry?: number | undefined;
  readonly before?: number | undefined;
  /** The before marker takes Danger's colour only when the position was in Danger; Caution has no colour. */
  readonly beforeState?: RiskState | undefined;
  /** The marker follows a ruler under the finger, so it glides from one step to the next. */
  readonly moves?: boolean;
  /**
   * The position has just opened: the fill and the marker travel to the distance once, on this timeline, and the
   * ticks they pass answer. The scale (track, ticks, liquidation line) is still from the first frame.
   */
  readonly born?: OpenTimeline | undefined;
}) {
  const danger = state === "danger";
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
        className={`absolute top-[9px] right-0 left-[2px] h-2 origin-left ${moves ? "demo-meter-fill" : ""}`}
        style={{ transform: `scaleX(${to})`, backgroundColor: danger ? "var(--color-risk-danger)" : "var(--color-text-secondary)" }}
      />
      {entry === undefined ? null : <i data-meter="entry" className="absolute top-[4px] h-12 w-px bg-text-secondary" style={{ left: left(entry) }} />}
      <i className={`absolute left-0 w-[2px] bg-text-primary ${danger ? "top-0 h-20" : "top-[3px] h-[14px]"}`} />
      {before === undefined ? null : (
        <i
          data-before-state={beforeState}
          className={`absolute top-[5px] -ml-[5px] size-10 rounded-full border-2 bg-bg-canvas shadow-[0_0_0_2px_var(--color-bg-canvas)] ${beforeState === "danger" ? "border-risk-danger" : "border-text-secondary"}`}
          style={{ left: left(before) }}
        />
      )}
      <i
        data-meter="marker"
        className={`absolute top-[5px] -ml-[5px] size-10 rounded-full bg-text-primary shadow-[0_0_0_2px_var(--color-bg-canvas)] ${moves ? "demo-meter-dot" : ""}`}
        style={{ left: left(to) }}
      />
    </div>
  );
}

/** The state under the meter: the triangle and the heat colour only for Danger, grey otherwise. */
export function StateLine({ state, children }: { readonly state: RiskState; readonly children: string }) {
  return (
    <span className={`type-wide-caption flex items-center gap-6 ${state === "danger" ? "text-risk-danger" : "text-text-secondary"}`}>
      {state === "danger" ? <DangerGlyph className="shrink-0" /> : null}
      {children}
    </span>
  );
}

/**
 * One reading of the distance, the same on every surface: the figure in its state's width, beside it what it is and
 * the price it is measured to, the meter, and the state. Where they do not fit beside each other, at the largest text,
 * the two lines go under the figure.
 */
export function ReadingLayout({
  size,
  state,
  figure,
  liquidation,
  meter,
  line,
  figureClass = "",
}: {
  /** In a sheet, 36; on the position and on its result, 44. */
  readonly size: "sheet" | "screen";
  readonly state: RiskState;
  readonly figure: string;
  readonly liquidation: string | undefined;
  readonly meter: ReactNode;
  readonly line?: ReactNode;
  readonly figureClass?: string;
}) {
  return (
    <div aria-hidden="true" className="flex flex-col gap-12">
      <p data-reading-line className="flex flex-wrap items-center gap-x-12">
        <span
          data-meter-state={state}
          className={`demo-distance-figure whitespace-nowrap text-text-primary ${size === "sheet" ? "text-[36px] leading-[40px]" : "text-[44px] leading-[52px]"} ${figureClass}`}
          style={{ fontVariationSettings: meterAxes(state) }}
        >
          {figure}
        </span>
        <span className="type-wide-caption flex flex-col text-text-secondary">
          <span>to liquidation</span>
          {liquidation ? <span>at {liquidation}</span> : null}
        </span>
      </p>
      <div data-reading-meter>{meter}</div>
      {line ? <div data-reading-state>{line}</div> : null}
    </div>
  );
}

/**
 * The reading of a position, or of the one an order would open. Position detail's card holds it, and the result of an
 * order shows it first, drawn once (`born`): it is one object in both places, so it can travel from one to the other.
 */
export function DistanceReading({
  size = "screen",
  distance,
  assessment,
  liquidation,
  direction,
  entryGap,
  before,
  born,
  quiet = false,
  dayMove,
}: {
  readonly size?: "sheet" | "screen";
  readonly distance: Decimal;
  readonly assessment: RiskAssessment;
  readonly liquidation: Decimal;
  readonly direction: Direction;
  readonly entryGap?: Decimal | undefined;
  /** Where the position is now, beside where an edit would leave it. */
  readonly before?: { readonly distance: Decimal; readonly liquidation: Decimal; readonly state: RiskState } | undefined;
  readonly born?: OpenTimeline | undefined;
  /** Something else on the screen says it aloud. */
  readonly quiet?: boolean;
  /** The market's move over a day, shown under the meter while no warning applies: see `dayMoveLabel`. */
  readonly dayMove?: string | undefined;
}) {
  const { state } = assessment;
  const land = born ? ({ "--open-land": `${born.landAtMs}ms`, "--open-follow": `${born.followAtMs}ms` } as CSSProperties) : undefined;
  return (
    <div data-distance-reading style={land}>
      {quiet ? null : (
        <p className="sr-only">
          {readingSentence(distance, liquidation, direction, assessment)}
          {before ? ` Before, ${distanceText(before.distance, before.liquidation)}.` : ""}
        </p>
      )}
      <ReadingLayout
        size={size}
        state={state}
        figure={distanceText(distance, liquidation)}
        liquidation={hasLiquidationPrice(liquidation) ? liquidationPrice(liquidation, direction) : undefined}
        figureClass={born ? "demo-open-land" : ""}
        meter={
          <MeterTrack
            to={at(distance)}
            state={state}
            entry={entryGap && at(entryGap)}
            before={before && at(before.distance)}
            beforeState={before?.state}
            born={born}
          />
        }
        line={
          <div className={born ? "demo-open-follow" : undefined}>
            {/* With no warning and no day's move the line keeps its height, so the card never changes size. */}
            <StateLine state={state}>{meterStateLabel(assessment, dayMove) ?? "\u00a0"}</StateLine>
          </div>
        }
      />
    </div>
  );
}

/** The reading in a sheet, on an opaque raised card: 132 high in every state. */
export function DistanceCard(props: Omit<Parameters<typeof DistanceReading>[0], "size" | "born" | "entryGap">) {
  return (
    <div className="rounded-[16px] bg-bg-raised p-16">
      <DistanceReading size="sheet" {...props} />
    </div>
  );
}
