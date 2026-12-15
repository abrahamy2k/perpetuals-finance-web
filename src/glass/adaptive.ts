/**
 * Adaptive legibility. Native glass darkens over bright content so the label on it
 * stays readable. The lab measures the backdrop under each surface and turns its
 * brightness into a 0 to 1 strength that every renderer applies the same way.
 */

/** Relative luminance (WCAG) of an sRGB colour with 0 to 255 channels. */
export function relativeLuminance(red: number, green: number, blue: number): number {
  const linear = (channel: number): number => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
}

/** WCAG contrast ratio between two relative luminances. */
export function contrastRatio(a: number, b: number): number {
  const [light, dark] = a >= b ? [a, b] : [b, a];
  return (light + 0.05) / (dark + 0.05);
}

/** Mean luminance of RGBA pixels. */
export function meanLuminance(pixels: ArrayLike<number>): number {
  let total = 0;
  let count = 0;
  for (let index = 0; index + 3 < pixels.length; index += 4) {
    total += relativeLuminance(pixels[index] ?? 0, pixels[index + 1] ?? 0, pixels[index + 2] ?? 0);
    count += 1;
  }
  return count > 0 ? total / count : 0;
}

/**
 * Strength of the legibility veil for a backdrop luminance. Zero over the dark
 * canvas, rising smoothly once the backdrop is bright enough to threaten white text.
 */
export function adaptStrength(luminance: number, start = 0.08, end = 0.35): number {
  const t = Math.min(1, Math.max(0, (luminance - start) / (end - start)));
  return t * t * (3 - 2 * t);
}
