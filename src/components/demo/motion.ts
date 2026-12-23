import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";

const REDUCE_MOTION = "(prefers-reduced-motion: reduce)";

/** Reduce Motion from the system, or from the embedding page through `data-motion="reduce"` on the shell. */
export function reducedMotion(): boolean {
  if (typeof window.matchMedia === "function" && window.matchMedia(REDUCE_MOTION).matches) return true;
  return document.querySelector('[data-motion="reduce"]') !== null;
}

function subscribe(onChange: () => void): () => void {
  if (typeof window.matchMedia !== "function") return () => undefined;
  const query = window.matchMedia(REDUCE_MOTION);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export function useReduceMotion(): boolean {
  return useSyncExternalStore(subscribe, reducedMotion, () => false);
}

/** The step, in ms: a state that changes, a block that opens, a position that changes form. On `ease/out-quart`. */
export const STEP_MS = 240;

/**
 * The press, one response for everything that can be tapped: it gives way `perSide` px on each side of its longer
 * edge, whatever its size, and never goes under `smallest`. With Reduce Motion it dims to `dim` and does not move.
 */
export const PRESS = { inMs: 100, outMs: 200, perSide: 3, smallest: 0.94, dim: 0.7 } as const;

export function pressScale(width: number, height: number): number {
  const edge = Math.max(width, height);
  return edge > 0 ? Math.max(PRESS.smallest, 1 - (2 * PRESS.perSide) / edge) : 1;
}

/**
 * The splash, in ms. The field comes in from the canvas colour over `field`. The mark eases in over `logo`,
 * starting `logoDelay` after the field began. Home waits for live prices and for the mark to have rested
 * `rest`. If prices take longer than `slowLine`, a line under the mark says what is being waited for; words
 * come in over `words`. Then the splash leaves over `handOver` while Home's blocks come in.
 * The CSS that draws each part (`demo-splash`, `demo-splash-cover`, `demo-splash-logo`, `demo-splash-words`) uses the same values.
 */
export const SPLASH_MS = { field: 300, logoDelay: 150, logo: 600, rest: 400, slowLine: 2000, words: 200, handOver: 320 } as const;

/** How long the splash is on screen at the least: the mark in, then at rest. Without motion it is simply there, then rests. */
export function splashSeenMs(reduced: boolean): number {
  return reduced ? SPLASH_MS.rest : SPLASH_MS.logoDelay + SPLASH_MS.logo + SPLASH_MS.rest;
}

/**
 * Home's entrance from the splash, in ms: each block comes in over `rise`, `apart` after the one before, in
 * reading order with the dock last; `all` is when every one of them has landed. The rise is 8 px.
 * The CSS (`data-enter`) uses the same values.
 */
export const HOME_ENTRANCE_MS = { rise: 360, apart: 50, all: 800 } as const;

/**
 * The end of a position the person closed in full, in ms. On its detail, from the moment the close is confirmed: the
 * line of its distance fades (`line`, after `sheet`), then the rest (`out`), and the summary takes its place at
 * `summary`. On Positions, from the summary's Done: its row is still there while the screen comes into view
 * (`seen`, which holds the fade of `travel`), fades (`row`), and the list settles over the step while its result arrives as the first row of History.
 * The CSS that draws each part (`data-ending`, `data-leaving`, `demo-resized`) uses the same values.
 */
export const CLOSED_MS = { sheet: 140, line: 200, out: 120, summary: 460, seen: 380, row: 140 } as const;

/**
 * Add margin, from the form to its result, in ms from the frame the result begins. The sheet resizes over
 * `sheet`; the figure holds its old width through `hold` more, long enough to be read, then steps once.
 * The CSS that draws each part (`demo-form-out`, `demo-result-in`, `demo-sheet-resize`, `demo-figure-step`) uses the same values.
 */
export const RESULT_MS = { formOut: 160, resultIn: 200, sheet: 420, hold: 200, step: STEP_MS } as const;

/**
 * Leaves an order's result for the next screen in one movement (the browser's view transition): `view` carries the
 * reading to Position detail, `done` lets it go, and `closed` is the same from the end of a position. With Reduce Motion, or where the browser has none, the change is
 * immediate.
 */
export function travel(to: "view" | "done" | "closed", change: () => void): void {
  if (reducedMotion() || typeof document.startViewTransition !== "function") {
    change();
    return;
  }
  const root = document.documentElement;
  root.dataset.travel = to;
  // The field stays lit behind the two screens as one leaves and the other comes: the same file, already loaded.
  const field = document.querySelector<HTMLImageElement>("[data-field] img")?.currentSrc;
  if (field) root.style.setProperty("--field-image", `url("${field}")`);
  const transition = document.startViewTransition(() => flushSync(change));
  // One that the browser skips, in a hidden tab or for a newer one, has still made its change.
  transition.ready.catch(() => undefined);
  const end = () => {
    if (current === transition) delete root.dataset.travel;
  };
  current = transition;
  transition.finished.then(end, end);
}

let current: ViewTransition | undefined;
