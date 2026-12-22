import type { Decimal } from "./decimal";
import { RISK_RULE, meterPosition } from "./risk";

/**
 * The moment a position opens: the Distance meter is drawn on the result, from the liquidation line out to the
 * position's distance. One timeline, worked out here, so the web, the Swift app and their haptics read the same
 * instants. The figure is never part of the travel: it is shown once, final, when the marker comes to rest.
 */

/** A cubic bezier easing, as CSS writes it. */
export type Curve = readonly [number, number, number, number];

export const OPEN_MOMENT = {
  /** The result screen is still fading in (240 ms): the draw waits this long, so its start is seen. */
  delayMs: 100,
  /** The draw lasts `base + perTrack × travel`, travel as a share of the track: a short distance is a short draw. */
  drawBaseMs: 160,
  drawPerTrackMs: 420,
  /** `ease/in-out-cubic`: the marker leaves from rest and comes to rest. */
  drawCurve: [0.645, 0.045, 0.355, 1] as Curve,
  /** The marker is at rest, to the eye, once this share of the travel is done. The figure and the firm tick land here. */
  restAt: 0.985,
  /** The figure: `duration/step` on `ease/out-quart`, opacity only. */
  landMs: 240,
  /** The state word, and the receipt's rows: this long after the figure starts, `duration/fade`. */
  followAfterMs: 100,
  followMs: 200,
  /** A threshold tick, as the marker passes it. */
  tickMs: 280,
} as const;

export interface OpenTimeline {
  /** Where the marker comes to rest, 0 to 1 on the track. It starts on the liquidation line. */
  readonly to: number;
  readonly delayMs: number;
  readonly drawMs: number;
  /** The thresholds the marker passes, in order, with the instant it does. iOS: one light tick each. */
  readonly crossings: readonly { readonly threshold: "2" | "5"; readonly atMs: number }[];
  /** The marker rests: the figure starts to show, the entry tick is set. iOS: one firm tick. */
  readonly landAtMs: number;
  readonly followAtMs: number;
  /** Everything is still. */
  readonly endMs: number;
}

/** Progress of a CSS cubic bezier at time `t`, both 0 to 1. */
export function eased(curve: Curve, t: number): number {
  const [x1, y1, x2, y2] = curve;
  const at = (a: number, b: number, u: number) => 3 * a * u * (1 - u) ** 2 + 3 * b * u ** 2 * (1 - u) + u ** 3;
  let low = 0;
  let high = 1;
  for (let i = 0; i < 40; i += 1) {
    const mid = (low + high) / 2;
    if (at(x1, x2, mid) < t) low = mid;
    else high = mid;
  }
  return at(y1, y2, (low + high) / 2);
}

/** The time, 0 to 1, at which the curve reaches `progress`. */
export function timeFor(curve: Curve, progress: number): number {
  let low = 0;
  let high = 1;
  for (let i = 0; i < 40; i += 1) {
    const mid = (low + high) / 2;
    if (eased(curve, mid) < progress) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

export function openTimeline(distance: Decimal): OpenTimeline {
  const to = meterPosition(distance).fraction.toNumber();
  const { delayMs, drawBaseMs, drawPerTrackMs, drawCurve, restAt, landMs, followAfterMs, followMs } = OPEN_MOMENT;
  const drawMs = Math.round(drawBaseMs + drawPerTrackMs * to);
  const thresholds = [
    { threshold: "2" as const, at: meterPosition(RISK_RULE.distanceDangerBelow).fraction.toNumber() },
    { threshold: "5" as const, at: meterPosition(RISK_RULE.distanceCautionBelow).fraction.toNumber() },
  ];
  const crossings = thresholds
    .filter(({ at }) => at < to)
    .map(({ threshold, at }) => ({ threshold, atMs: Math.round(delayMs + drawMs * timeFor(drawCurve, at / to)) }));
  const landAtMs = Math.round(delayMs + drawMs * timeFor(drawCurve, restAt));
  const followAtMs = landAtMs + followAfterMs;
  return { to, delayMs, drawMs, crossings, landAtMs, followAtMs, endMs: Math.max(landAtMs + landMs, followAtMs + followMs) };
}
