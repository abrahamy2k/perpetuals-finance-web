import type { AmbientToken } from "@/tokens/tokens";
import type { Specimen } from "./geometry";
import type { GlassVariant } from "./material";
import type { RendererId } from "./renderers";

export type RendererRequest = RendererId | "auto";

export interface LabConfig {
  readonly renderer: RendererRequest;
  readonly specimen: Specimen;
  readonly variant: GlassVariant;
  readonly ambient: AmbientToken;
  readonly stress: boolean;
  readonly merged: boolean;
  /** `undefined` follows the system setting. */
  readonly reduceTransparency: boolean | undefined;
  readonly reduceMotion: boolean | undefined;
}

export const DEFAULT_LAB: LabConfig = {
  renderer: "auto",
  specimen: "controls",
  variant: "regular",
  ambient: "neutral",
  stress: false,
  merged: false,
  reduceTransparency: undefined,
  reduceMotion: undefined,
};

type Params = Readonly<Record<string, string | string[] | undefined>>;

function pick<T extends string>(value: string | string[] | undefined, allowed: readonly T[], fallback: T): T {
  const text = Array.isArray(value) ? value[0] : value;
  return allowed.find((option) => option === text) ?? fallback;
}

function flag(value: string | string[] | undefined): boolean | undefined {
  const text = Array.isArray(value) ? value[0] : value;
  if (text === "1") return true;
  if (text === "0") return false;
  return undefined;
}

/** Reads the lab state from the query string, so a link or an embed can open any setup. */
export function parseLabConfig(params: Params): LabConfig {
  // Aliases used by the case page: `glass=regular|clear|solid` and `motion=reduce`.
  const glass = pick(params.glass, ["regular", "clear", "solid", "none"], "none");
  const motion = pick(params.motion, ["reduce", "none"], "none");
  return {
    renderer: pick(params.renderer, ["auto", "lens", "displacement", "frost", "solid"], DEFAULT_LAB.renderer),
    specimen: pick(params.specimen, ["controls", "sheet"], DEFAULT_LAB.specimen),
    variant: glass === "regular" || glass === "clear" ? glass : pick(params.variant, ["regular", "clear", "tinted"], DEFAULT_LAB.variant),
    ambient: pick(params.ambient, ["neutral", "caution", "danger"], DEFAULT_LAB.ambient),
    stress: flag(params.stress) ?? false,
    merged: flag(params.merge) ?? false,
    reduceTransparency: glass === "solid" ? true : flag(params.rt),
    reduceMotion: motion === "reduce" ? true : flag(params.rm),
  };
}
