import { channels, palette } from "@/tokens/tokens";
import type { LensMaterial } from "./lensRenderer";

/**
 * Material variants, named after the native API (`Glass.regular`, `Glass.clear`,
 * and `.tint` for the one prominent action). The Figma effect styles that will carry
 * these (`Glass/Regular`, `Glass/Clear`, `Glass/Tinted Primary`) are still pending,
 * so the strengths below are a starting point for the Design System lead to tune.
 */
export type GlassVariant = "regular" | "clear" | "tinted";

export const VARIANTS: readonly GlassVariant[] = ["regular", "clear", "tinted"];

export const VARIANT_NAMES: Record<GlassVariant, string> = {
  regular: "Regular",
  clear: "Clear",
  tinted: "Tinted primary",
};

const WHITE = channels(palette.white100);
const CANVAS = channels(palette.ink950);
const PRIMARY = channels(palette.teal600);

export function lensMaterial(variant: GlassVariant): LensMaterial {
  switch (variant) {
    case "regular":
      return { blurLevel: 3.2, tint: WHITE, tintAmount: 0.08, refraction: 14, dispersion: 0.18, specular: 0.55, veil: CANVAS, veilAmount: 0.85 };
    case "clear":
      return { blurLevel: 0.6, tint: WHITE, tintAmount: 0.03, refraction: 18, dispersion: 0.22, specular: 0.7, veil: CANVAS, veilAmount: 0.75 };
    case "tinted":
      return { blurLevel: 3.2, tint: PRIMARY, tintAmount: 0.62, refraction: 14, dispersion: 0.12, specular: 0.5, veil: CANVAS, veilAmount: 0.6 };
  }
}

/** Blur in CSS pixels that matches the lens mip level closely enough for side by side comparison. */
export function cssBlur(variant: GlassVariant): number {
  return variant === "clear" ? 3 : 14;
}
