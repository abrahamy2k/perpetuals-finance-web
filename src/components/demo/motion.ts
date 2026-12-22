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
 * Add margin, from the form to its result, in ms from the frame the result begins. The sheet resizes over
 * `sheet`; the figure holds its old width through `hold` more, long enough to be read, then steps once.
 * The CSS that draws each part (`demo-form-out`, `demo-result-in`, `demo-sheet-resize`, `demo-figure-step`) uses the same values.
 */
export const RESULT_MS = { formOut: 160, resultIn: 200, sheet: 420, hold: 200, step: 240 } as const;
