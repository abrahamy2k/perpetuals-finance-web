/**
 * The glass of Home's cards, the rewards and the banner: a thick clear lens over the light behind the page. The light
 * is one known picture that stands still, so what each point of a card shows of it can be worked out. The bend starts
 * in the middle and grows to the edge, where the glass looks well past itself, and red and blue bend by different
 * amounts. The same figures as the shader of the iPhone app.
 */
export const LENS = {
  /** How far past its edge the glass looks, in px. */
  bend: 140,
  /** How far apart red and blue bend. */
  dispersion: 0.3,
  /** How much light it gathers, over the light of the picture: in the middle and at the edge. */
  middle: 2.3 * 0.6,
  edge: 2.3 * 1.5,
  /** The middle takes in this much more than its own size, so the light crosses it faster than the card moves. */
  wide: 0.35,
} as const;

/** The light as what it adds to the canvas, small: it is soft, and a sample every few px is all there is to see. */
export interface LightMap {
  readonly columns: number;
  readonly rows: number;
  /** Red, green and blue of each sample, 0 to 1. */
  readonly added: Float32Array;
}

export interface Lens {
  readonly columns: number;
  readonly rows: number;
  /** Where each point looks, from the corner of the card: x and y for red, green and blue. */
  readonly looks: Float32Array;
  readonly gathers: Float32Array;
}

/** `pixels` is red, green, blue and opacity, 0 to 255, not premultiplied. */
export function lightMap(columns: number, rows: number, pixels: ArrayLike<number>, canvas: readonly [number, number, number]): LightMap {
  const added = new Float32Array(columns * rows * 3);
  for (let at = 0; at < columns * rows; at += 1) {
    const opacity = (pixels[at * 4 + 3] ?? 0) / 255;
    for (let colour = 0; colour < 3; colour += 1) {
      added[at * 3 + colour] = opacity * ((pixels[at * 4 + colour] ?? 0) / 255 - (canvas[colour] ?? 0));
    }
  }
  return { columns, rows, added };
}

/** A lens for a card of this size, with `density` points for each px. */
export function buildLens(width: number, height: number, density: number): Lens {
  const columns = Math.max(1, Math.round(width * density));
  const rows = Math.max(1, Math.round(height * density));
  const looks = new Float32Array(columns * rows * 6);
  const gathers = new Float32Array(columns * rows);
  // Measured on a rounder shape than the card, so the bend turns its corners without a crease.
  const round = Math.min(width, height) / 2;
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const x = ((column + 0.5) / columns) * width;
      const y = ((row + 0.5) / rows) * height;
      const fromX = x - width / 2;
      const fromY = y - height / 2;
      const cornerX = Math.max(0, Math.abs(fromX) - width / 2 + round);
      const cornerY = Math.max(0, Math.abs(fromY) - height / 2 + round);
      const reach = Math.hypot(cornerX, cornerY);
      const curve = Math.min(1, reach / round) ** 3;
      const push = reach > 0 ? (curve * LENS.bend) / reach : 0;
      const outX = Math.sign(fromX) * cornerX * push;
      const outY = Math.sign(fromY) * cornerY * push;
      const spread = 1 + LENS.wide * (1 - curve);
      const index = row * columns + column;
      for (let colour = 0; colour < 3; colour += 1) {
        const bent = 1 + (1 - colour) * LENS.dispersion;
        looks[index * 6 + colour * 2] = width / 2 + fromX * spread + outX * bent;
        looks[index * 6 + colour * 2 + 1] = height / 2 + fromY * spread + outY * bent;
      }
      gathers[index] = LENS.middle + (LENS.edge - LENS.middle) * curve;
    }
  }
  return { columns, rows, looks, gathers };
}

/** Past an edge of the picture it folds back, so there is always something to bend. */
function folded(at: number, count: number): number {
  const turn = 2 * count;
  const inside = ((Math.floor(at) % turn) + turn) % turn;
  return inside < count ? inside : turn - 1 - inside;
}

export interface Place {
  /** The corner of the picture of the light, from the corner of the card, and its size. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Paints what the lens shows into `out`, red, green, blue and opacity. */
export function paintLens(lens: Lens, light: LightMap, place: Place, canvas: readonly [number, number, number], out: Uint8ClampedArray): void {
  const { looks, gathers } = lens;
  const { columns, rows, added } = light;
  const across = columns / place.width;
  const down = rows / place.height;
  for (let index = 0; index < gathers.length; index += 1) {
    const gather = gathers[index] ?? 0;
    for (let colour = 0; colour < 3; colour += 1) {
      const u = ((looks[index * 6 + colour * 2] ?? 0) - place.x) * across - 0.5;
      const v = ((looks[index * 6 + colour * 2 + 1] ?? 0) - place.y) * down - 0.5;
      const right = u - Math.floor(u);
      const under = v - Math.floor(v);
      const [left, next] = [folded(u, columns), folded(u + 1, columns)];
      const [top, foot] = [folded(v, rows) * columns, folded(v + 1, rows) * columns];
      const above = (added[(top + left) * 3 + colour] ?? 0) * (1 - right) + (added[(top + next) * 3 + colour] ?? 0) * right;
      const below = (added[(foot + left) * 3 + colour] ?? 0) * (1 - right) + (added[(foot + next) * 3 + colour] ?? 0) * right;
      out[index * 4 + colour] = 255 * ((canvas[colour] ?? 0) + gather * (above * (1 - under) + below * under));
    }
    out[index * 4 + 3] = 255;
  }
}
