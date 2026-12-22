/**
 * The leverage ruler's physics (motion.md §12, ported from motion study 08). One bar per 1X, 36 px
 * apart. The ruler follows the finger 1:1, rubber bands past 1X and the market maximum, projects the
 * fling and settles on the nearest whole step with a critically damped spring, so it never overshoots.
 * It paints bars directly (transform, height, opacity, colour) and tells the sheet only when the
 * detent under the needle changes.
 */

export const STEP_PX = 36;
const SPRING_TRACK_S = 0.35;
const SPRING_GLIDE_S = 0.45;
/** Detents that arrive closer than this replace rather than roll (roll.flickGap). */
export const FLICK_GAP_MS = 120;
const LENS_STEPS = 2.6;
const BAR_REST = 44;
const BAR_LENS = 23;

export type DetentSource = "drag" | "glide";

export interface RulerOptions {
  readonly max: number;
  readonly initial: number;
  readonly reduceMotion: boolean;
  readonly onDetent: (leverage: number, source: DetentSource) => void;
}

interface Bar {
  readonly bar: HTMLElement;
  readonly label: HTMLElement;
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export function rubberBand(position: number, max: number): number {
  const band = (over: number) => ((1 - 1 / (over * 0.55 + 1)) / 0.55) * 0.6;
  if (position < 1) return 1 - band(1 - position);
  if (position > max) return max + band(position - max);
  return position;
}

/** Where a release lands: the position plus the fling's projection (UIScrollView normal deceleration). */
export function projectedStep(position: number, velocityStepsPerSecond: number, max: number): number {
  return clamp(Math.round(position + velocityStepsPerSecond * 0.325), 1, max);
}

/** Weight of the accent on a bar `dx` pixels from the needle: 1 at one step, 0 at half or one and a half. */
export function neighbourWeight(dx: number): number {
  return clamp(1 - Math.abs(Math.abs(dx) - STEP_PX) / (STEP_PX * 0.5), 0, 1);
}

export class RulerEngine {
  private readonly root: HTMLElement;
  private readonly bars: Bar[];
  private readonly cap: HTMLElement | null;
  private readonly options: RulerOptions;
  private reduceMotion: boolean;
  private position: number;
  private velocity = 0;
  private target: number;
  private response = SPRING_TRACK_S;
  private mode: "idle" | "drag" | "spring" = "idle";
  private glide = false;
  private detent: number;
  private drag: { x0: number; p0: number; samples: Array<[number, number]> } | null = null;
  private frame = 0;
  private last = 0;
  /** The width the ruler is drawn for: 0 until its dialog is open, then kept by the observer. */
  private width: number;
  private readonly resize: ResizeObserver | null;

  constructor(root: HTMLElement, options: RulerOptions) {
    this.root = root;
    this.options = options;
    this.reduceMotion = options.reduceMotion;
    this.position = options.initial;
    this.target = options.initial;
    this.detent = options.initial;
    this.bars = [...root.querySelectorAll<HTMLElement>("[data-bar]")].map((bar) => {
      const label = bar.nextElementSibling;
      if (!(label instanceof HTMLElement)) throw new Error("Each ruler bar needs its label next to it");
      return { bar, label };
    });
    this.cap = root.querySelector<HTMLElement>("[data-cap]");
    this.width = root.clientWidth;
    this.render();
    // The sheet builds the ruler before its dialog opens, when it has no width yet. The observer reports the
    // real one before the first frame is painted, and again whenever it changes.
    this.resize =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(([entry]) => {
            const width = entry?.contentRect.width ?? 0;
            if (width === 0 || width === this.width) return;
            this.width = width;
            this.render();
          });
    this.resize?.observe(root);
  }

  setReduceMotion(value: boolean): void {
    this.reduceMotion = value;
    this.render();
  }

  destroy(): void {
    this.resize?.disconnect();
    cancelAnimationFrame(this.frame);
  }

  down(x: number, now: number): void {
    this.mode = "drag";
    this.glide = false;
    this.drag = { x0: x, p0: this.position, samples: [[now, x]] };
  }

  move(x: number, now: number): void {
    if (this.mode !== "drag" || !this.drag) return;
    const { samples } = this.drag;
    samples.push([now, x]);
    while (samples.length > 2 && now - (samples[0]?.[0] ?? now) > 90) samples.shift();
    this.position = rubberBand(this.drag.p0 - (x - this.drag.x0) / STEP_PX, this.options.max);
    this.afterMove();
    this.render();
  }

  up(now: number): void {
    if (this.mode !== "drag" || !this.drag) return;
    const { samples } = this.drag;
    const first = samples[0];
    const latest = samples.at(-1);
    let velocity = 0;
    if (first && latest && latest[0] > first[0] && now - latest[0] <= 80) {
      velocity = -((latest[1] - first[1]) / STEP_PX) / ((latest[0] - first[0]) / 1000);
    }
    this.drag = null;
    // Momentum is the finger's own physics, so it stays under Reduce Motion; only decoration goes.
    this.target = projectedStep(this.position, velocity, this.options.max);
    this.velocity = velocity;
    this.response = SPRING_TRACK_S;
    this.glide = false;
    this.startSpring();
  }

  /** Chips, Home and End: the needle glides; figures replace during the glide. */
  glideTo(leverage: number): void {
    this.target = clamp(leverage, 1, this.options.max);
    this.glide = true;
    this.response = SPRING_GLIDE_S;
    if (this.reduceMotion) return this.jump();
    this.startSpring();
  }

  /** Arrow keys and Page Up or Down. */
  nudge(steps: number): void {
    // Repeated presses add up: each one moves on from where the last one is heading.
    const from = this.mode === "spring" ? this.target : this.detent;
    this.target = clamp(from + steps, 1, this.options.max);
    this.glide = Math.abs(steps) > 1;
    this.response = SPRING_TRACK_S;
    if (this.reduceMotion) return this.jump();
    this.startSpring();
  }

  private jump(): void {
    this.position = this.target;
    this.velocity = 0;
    this.mode = "idle";
    this.afterMove();
    this.render();
  }

  private startSpring(): void {
    this.mode = "spring";
    if (this.frame) return;
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  }

  private readonly tick = (time: number): void => {
    const elapsed = Math.min(48, time - this.last);
    this.last = time;
    for (let t = 0; t < elapsed; t += 4) {
      const dt = Math.min(4, elapsed - t) / 1000;
      const w = (2 * Math.PI) / this.response;
      const acceleration = -w * w * (this.position - this.target) - 2 * w * this.velocity;
      this.velocity += acceleration * dt;
      this.position += this.velocity * dt;
      if (Math.abs(this.position - this.target) < 0.002 && Math.abs(this.velocity) < 0.02) {
        this.position = this.target;
        this.velocity = 0;
        this.mode = "idle";
        break;
      }
      this.afterMove();
    }
    this.afterMove();
    this.render();
    this.frame = this.mode === "spring" ? requestAnimationFrame(this.tick) : 0;
  };

  private afterMove(): void {
    const leverage = clamp(Math.round(this.position), 1, this.options.max);
    if (leverage === this.detent) return;
    this.detent = leverage;
    this.options.onDetent(leverage, this.glide ? "glide" : "drag");
  }

  private render(): void {
    const centre = this.width / 2;
    for (let i = 0; i < this.bars.length; i += 1) {
      const entry = this.bars[i];
      if (!entry) continue;
      const { bar, label } = entry;
      const dx = (i + 1 - this.position) * STEP_PX;
      const hidden = Math.abs(dx) > centre + STEP_PX;
      bar.hidden = hidden;
      label.hidden = hidden;
      if (hidden) continue;
      const lens = this.reduceMotion || Math.abs(dx) >= LENS_STEPS * STEP_PX ? 0 : Math.cos((Math.PI * dx) / (2 * LENS_STEPS * STEP_PX)) ** 2;
      const height = BAR_REST + BAR_LENS * lens;
      const near = neighbourWeight(dx);
      const fadeUnderNeedle = Math.abs(dx) < STEP_PX * 0.5 ? Math.abs(dx) / (STEP_PX * 0.5) : 1;
      const base = fadeUnderNeedle * (0.64 + 0.08 * lens);
      const left = `${(centre + dx).toFixed(2)}px`;
      bar.style.left = left;
      bar.style.height = `${height.toFixed(1)}px`;
      bar.style.opacity = (base + (0.6 - base) * near).toFixed(3);
      bar.style.backgroundColor = near > 0 ? `color-mix(in srgb, var(--ruler-accent) ${(near * 100).toFixed(1)}%, #fff)` : "";
      label.style.left = left;
      label.style.bottom = `${(8 + height + 4).toFixed(1)}px`;
      // The label under the needle clears over a whole step, and numbers grow at most 8%.
      const clear = clamp((Math.abs(dx) - STEP_PX * 0.35) / (STEP_PX * 0.55), 0, 1);
      label.style.opacity = (clear * (0.64 + 0.36 * lens)).toFixed(3);
      label.style.transform = `scale(${(1 + 0.08 * lens).toFixed(3)})`;
    }
    if (this.cap) {
      const dx = (this.options.max + 0.75 - this.position) * STEP_PX;
      this.cap.style.left = `${(centre + dx).toFixed(2)}px`;
      this.cap.hidden = Math.abs(dx) > centre + STEP_PX;
    }
  }
}
