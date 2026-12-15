import type { AmbientToken } from "@/tokens/tokens";
import { ambient, color, cssColor } from "@/tokens/tokens";

/**
 * The backdrop every renderer refracts: the canvas colour, one ambient glow from the
 * top of the stage, and price rows that scroll beneath the glass. It is drawn once
 * per frame into a 2D canvas, so all four renderers see exactly the same pixels.
 * Demo data, not real prices.
 */

export interface SceneRow {
  readonly ticker: string;
  readonly name: string;
  readonly price: string;
  readonly change: string;
  readonly isGain: boolean;
}

export interface SceneState {
  readonly width: number;
  readonly height: number;
  readonly pixelRatio: number;
  readonly rows: readonly SceneRow[];
  /** Scroll position of the rows, in CSS pixels. */
  readonly scroll: number;
  readonly ambient: AmbientToken;
  /** Adds bright blocks to the rows, to test legibility over light content. */
  readonly stress: boolean;
  readonly fontFamily: string;
}

export const ROW_HEIGHT = 64;
const SIDE = 16;

const CANVAS = cssColor(color["bg-canvas"]);
const PRIMARY = cssColor(color["text-primary"]);
const SECONDARY = cssColor(color["text-secondary"]);
const GAIN = cssColor(color["text-gain"]);
const LOSS = cssColor(color["text-loss"]);
const DIVIDER = cssColor(color["border-subtle"]);
const ACCENT = cssColor(color["text-accent"]);

export function drawScene(context: CanvasRenderingContext2D, state: SceneState): void {
  const { width, height, pixelRatio } = state;
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  context.fillStyle = CANVAS;
  context.fillRect(0, 0, width, height);

  const glow = ambient[state.ambient];
  const radius = Math.max(width, height) * 0.85;
  const gradient = context.createRadialGradient(width / 2, -height * 0.12, 0, width / 2, -height * 0.12, radius);
  const hex = Number.parseInt(glow.color.hex.slice(1), 16);
  const rgb = `${(hex >> 16) & 255}, ${(hex >> 8) & 255}, ${hex & 255}`;
  gradient.addColorStop(0, `rgba(${rgb}, ${glow.maxAlpha})`);
  gradient.addColorStop(1, `rgba(${rgb}, 0)`);
  context.fillStyle = gradient;
  context.fillRect(0, 0, width, height);

  if (state.rows.length === 0) return;
  const total = state.rows.length * ROW_HEIGHT;
  const offset = ((state.scroll % total) + total) % total;
  const first = Math.floor(offset / ROW_HEIGHT);
  const visible = Math.ceil(height / ROW_HEIGHT) + 1;

  context.textBaseline = "alphabetic";
  for (let index = 0; index < visible; index += 1) {
    const rowIndex = (first + index) % state.rows.length;
    const row = state.rows[rowIndex];
    if (!row) continue;
    const top = index * ROW_HEIGHT - (offset % ROW_HEIGHT);
    drawRow(context, row, top, width, state, rowIndex);
  }
}

function drawRow(context: CanvasRenderingContext2D, row: SceneRow, top: number, width: number, state: SceneState, index: number): void {
  const family = state.fontFamily;
  if (state.stress && index % 3 === 1) {
    context.fillStyle = index % 2 === 0 ? ACCENT : PRIMARY;
    roundRect(context, SIDE, top + 10, width - SIDE * 2, ROW_HEIGHT - 20, 12);
    context.fill();
    return;
  }

  context.textAlign = "left";
  context.fillStyle = PRIMARY;
  context.font = `650 16px ${family}`;
  context.fillText(row.ticker, SIDE, top + 28);
  context.fillStyle = SECONDARY;
  context.font = `400 13px ${family}`;
  context.fillText(row.name, SIDE, top + 47);

  context.textAlign = "right";
  context.fillStyle = PRIMARY;
  context.font = `550 15px ${family}`;
  context.fillText(row.price, width - SIDE, top + 28);
  context.fillStyle = row.isGain ? GAIN : LOSS;
  context.font = `550 13px ${family}`;
  context.fillText(row.change, width - SIDE, top + 47);

  context.fillStyle = DIVIDER;
  context.fillRect(SIDE, top + ROW_HEIGHT - 1, width - SIDE * 2, 1);
}

function roundRect(context: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + w, y, x + w, y + h, r);
  context.arcTo(x + w, y + h, x, y + h, r);
  context.arcTo(x, y + h, x, y, r);
  context.arcTo(x, y, x + w, y, r);
  context.closePath();
}
