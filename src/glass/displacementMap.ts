import { roundedRectDistance } from "./geometry";

export interface DisplacementOptions {
  readonly width: number;
  readonly height: number;
  readonly radius: number;
  /** Width of the refracting rim, in pixels. */
  readonly bezel: number;
}

/**
 * RGBA pixels for an `feDisplacementMap` that bends content at the rim of a rounded
 * rectangle. Red and green carry the x and y offset around a neutral 128; the
 * centre is flat glass, so it stays neutral. Offsets point outward, so the rim shows
 * content from just past the edge, compressed, as a convex lens does.
 */
export function displacementMap({ width, height, radius, bezel }: DisplacementOptions): Uint8ClampedArray<ArrayBuffer> {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const data = new Uint8ClampedArray(new ArrayBuffer(w * h * 4));
  const shape = { x: 0, y: 0, width: w, height: h, radius };
  const epsilon = 0.5;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const px = x + 0.5;
      const py = y + 0.5;
      const distance = roundedRectDistance(px, py, shape);
      const depth = Math.min(1, Math.max(0, -distance / bezel));
      const strength = (1 - depth) * (1 - depth);
      let dx = 0;
      let dy = 0;
      if (strength > 0) {
        const gx = roundedRectDistance(px + epsilon, py, shape) - roundedRectDistance(px - epsilon, py, shape);
        const gy = roundedRectDistance(px, py + epsilon, shape) - roundedRectDistance(px, py - epsilon, shape);
        const length = Math.hypot(gx, gy) || 1;
        dx = (gx / length) * strength;
        dy = (gy / length) * strength;
      }
      const offset = (y * w + x) * 4;
      data[offset] = Math.round(128 + dx * 127);
      data[offset + 1] = Math.round(128 + dy * 127);
      data[offset + 2] = 128;
      data[offset + 3] = 255;
    }
  }
  return data;
}
