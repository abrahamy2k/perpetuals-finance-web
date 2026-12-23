import type { RiskState } from "@/core/risk";

/**
 * Leverage sheet geometry. The reading card hugs
 * its content: 104 px at Safe, 132 px with the state line, and what the two lines beside the figure take when the
 * text is large and they fall under it. The sheet is bottom anchored and grows upward
 * by the same, so the ruler, the chips and Done never move.
 */
export const LEVERAGE_LAYOUT = {
  toolbar: 64,
  panelTop: 8,
  valueGap: 16,
  value: 64,
  /** Value to ruler: 4 px (was 16). */
  rulerGap: 4,
  ruler: 132,
  chipsGap: 16,
  chips: 44,
  /** Chips to Done: the panel's 16 px bottom padding plus 8. */
  doneGap: 24,
  done: 48,
  bottom: 24,
  /** Floating inset from the screen's bottom edge. */
  inset: 8,
} as const;

export function cardHeight(state: RiskState, dropped = 0): number {
  return (state === "safe" ? 104 : 132) + dropped;
}

export function sheetHeight(state: RiskState, dropped = 0): number {
  const l = LEVERAGE_LAYOUT;
  return l.toolbar + l.panelTop + cardHeight(state, dropped) + l.valueGap + l.value + l.rulerGap + l.ruler + l.chipsGap + l.chips + l.doneGap + l.done + l.bottom;
}

/** Distance from the screen's bottom edge to the ruler's top. Constant across states by construction. */
export function rulerTopFromBottom(state: RiskState): number {
  const l = LEVERAGE_LAYOUT;
  return l.inset + sheetHeight(state) - (l.toolbar + l.panelTop + cardHeight(state) + l.valueGap + l.value + l.rulerGap);
}
