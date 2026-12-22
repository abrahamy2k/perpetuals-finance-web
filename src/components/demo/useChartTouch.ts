"use client";

import { useSyncExternalStore } from "react";
import type { ChartTouch, ChartTouchState } from "./chartTouch";
import { AT_REST } from "./chartTouch";

/** Follows the point being read. Only the parts that move with the finger use it. */
export function useChartTouch(touch: ChartTouch): ChartTouchState {
  return useSyncExternalStore(touch.subscribe, touch.get, () => AT_REST);
}
