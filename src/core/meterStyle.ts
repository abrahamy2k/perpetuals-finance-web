import type { RiskState } from "./risk";

/**
 * The signature rule: wherever a Distance meter appears, its figure takes its
 * state's width and weight, stepped, never continuous. The component owns the mapping, so a new meter
 * surface inherits it.
 */
export const METER_STYLE: Readonly<Record<RiskState, { readonly wdth: number; readonly wght: number }>> = {
  safe: { wdth: 125, wght: 400 },
  caution: { wdth: 106, wght: 520 },
  danger: { wdth: 88, wght: 680 },
};

/** Every surface with a Distance meter, and so with the stepped figure, named as the shared vectors name them. */
export const METER_SURFACES = ["T2 Leverage sheet", "T4 Review", "P4 Add margin before", "P4 Add margin after", "P2 Position detail"] as const;

/** The step between states, `duration/step`. */
export const METER_STEP_MS = 240;

/** `font-variation-settings` for the figure: the weight goes through the axis, never through font-weight. */
export function meterAxes(state: RiskState): string {
  const { wdth, wght } = METER_STYLE[state];
  return `"wdth" ${wdth}, "wght" ${wght}`;
}
