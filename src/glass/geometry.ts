/** Shapes of the glass specimens, in CSS pixels with the origin at the stage's top left. */
export type ShapeKind = "capsule" | "circle" | "sheet";

export interface Shape {
  readonly id: string;
  readonly kind: ShapeKind;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly radius: number;
  /** 0 to 1. The DOM renderers fade a shape that has merged into another. */
  readonly opacity: number;
}

export type Specimen = "controls" | "sheet";

const MARGIN = 16;
const GAP = 12;
const BAR_HEIGHT = 64;
const BUTTON = 64;
const SHEET_RADIUS = 32;
const SHEET_INSET = 8;

/**
 * Lays out a specimen for a stage size. `merge` runs from 0 (apart) to 1 (the round
 * button has flowed into the end of the pill), the way grouped native glass unites.
 */
export function layoutSpecimen(specimen: Specimen, width: number, height: number, merge: number): Shape[] {
  const t = Math.min(1, Math.max(0, merge));
  if (specimen === "sheet") {
    const top = Math.round(height * 0.46);
    return [
      {
        id: "sheet",
        kind: "sheet",
        x: SHEET_INSET,
        y: top,
        width: width - SHEET_INSET * 2,
        height: height - top + SHEET_RADIUS,
        radius: SHEET_RADIUS,
        opacity: 1,
      },
    ];
  }
  const barWidth = Math.max(160, Math.min(300, width - MARGIN * 2 - BUTTON - GAP));
  const y = height - 24 - BAR_HEIGHT;
  const restX = MARGIN + barWidth + GAP;
  const mergedX = MARGIN + barWidth - BUTTON;
  return [
    { id: "bar", kind: "capsule", x: MARGIN, y, width: barWidth, height: BAR_HEIGHT, radius: BAR_HEIGHT / 2, opacity: 1 },
    {
      id: "button",
      kind: "circle",
      x: restX + (mergedX - restX) * t,
      y,
      width: BUTTON,
      height: BUTTON,
      radius: BUTTON / 2,
      opacity: t < 0.85 ? 1 : Math.max(0, Math.round((1 - (t - 0.85) / 0.15) * 1000) / 1000),
    },
  ];
}

/** Signed distance from a point to a rounded rectangle: negative inside, zero on the edge. */
export function roundedRectDistance(px: number, py: number, shape: Pick<Shape, "x" | "y" | "width" | "height" | "radius">): number {
  const halfWidth = shape.width / 2;
  const halfHeight = shape.height / 2;
  const radius = Math.min(shape.radius, halfWidth, halfHeight);
  const qx = Math.abs(px - (shape.x + halfWidth)) - halfWidth + radius;
  const qy = Math.abs(py - (shape.y + halfHeight)) - halfHeight + radius;
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inside = Math.min(Math.max(qx, qy), 0);
  return outside + inside - radius;
}

/** A smooth minimum: the liquid bridge between two shapes closer than `k`. */
export function smoothMin(a: number, b: number, k: number): number {
  if (k <= 0) return Math.min(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}
