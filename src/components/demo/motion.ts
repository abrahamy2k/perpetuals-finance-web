import { useSyncExternalStore } from "react";

const REDUCE_MOTION = "(prefers-reduced-motion: reduce)";

/** Reduce Motion from the system, or from the embedding page through `data-motion="reduce"` on the shell. */
export function reducedMotion(): boolean {
  if (typeof window.matchMedia === "function" && window.matchMedia(REDUCE_MOTION).matches) return true;
  return document.querySelector('[data-motion="reduce"]') !== null;
}

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia(REDUCE_MOTION);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export function useReduceMotion(): boolean {
  return useSyncExternalStore(subscribe, reducedMotion, () => false);
}

/**
 * The splash, in ms. It comes in over `in`. It is on screen at least `floor` from when it began, so the mark is
 * seen at rest. If prices take longer than `slowLine`, a line under the mark says what is being waited for.
 * Words come in over `words`. Then the whole splash leaves and Home arrives, together, over `handOver`.
 * The CSS that draws each part (`demo-splash`, `demo-splash-ground`, `demo-splash-words`, `data-arriving`) uses the same values.
 */
export const SPLASH_MS = { in: 400, floor: 900, slowLine: 2000, words: 200, handOver: 280 } as const;

/**
 * Add margin, from the form to its result, in ms from the frame the result begins. The sheet resizes over
 * `sheet`; the figure holds its old width through `hold` more, long enough to be read, then steps once.
 * The CSS that draws each part (`demo-form-out`, `demo-result-in`, `demo-sheet-resize`, `demo-figure-step`) uses the same values.
 */
export const RESULT_MS = { formOut: 160, resultIn: 200, sheet: 420, hold: 200, step: 240 } as const;
