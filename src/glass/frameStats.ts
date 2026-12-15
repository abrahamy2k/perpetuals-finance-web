/** Rolling frame timing, so the lab can show what the material costs while it runs. */
export interface FrameSummary {
  readonly samples: number;
  /** Median time between frames, in milliseconds. */
  readonly p50: number;
  /** 95th percentile time between frames, in milliseconds. */
  readonly p95: number;
  /** Frames per second from the median interval. */
  readonly fps: number;
  /** Share of intervals longer than 1.5 times the budget, 0 to 1. */
  readonly longFrameShare: number;
  /** Median main thread time spent by the lab's own work per frame, in milliseconds. */
  readonly workP50: number;
}

export class FrameStats {
  private readonly intervals: number[] = [];
  private readonly work: number[] = [];

  constructor(
    private readonly capacity = 240,
    private readonly budgetMs = 1000 / 60,
  ) {}

  add(intervalMs: number, workMs: number): void {
    if (!Number.isFinite(intervalMs) || intervalMs <= 0) return;
    this.intervals.push(intervalMs);
    this.work.push(Math.max(0, workMs));
    if (this.intervals.length > this.capacity) {
      this.intervals.shift();
      this.work.shift();
    }
  }

  reset(): void {
    this.intervals.length = 0;
    this.work.length = 0;
  }

  summary(): FrameSummary {
    const p50 = percentile(this.intervals, 0.5);
    const long = this.intervals.filter((value) => value > this.budgetMs * 1.5).length;
    return {
      samples: this.intervals.length,
      p50,
      p95: percentile(this.intervals, 0.95),
      fps: p50 > 0 ? 1000 / p50 : 0,
      longFrameShare: this.intervals.length > 0 ? long / this.intervals.length : 0,
      workP50: percentile(this.work, 0.5),
    };
  }
}

/** Nearest rank percentile. Returns 0 for an empty list. */
export function percentile(values: readonly number[], fraction: number): number {
  if (values.length === 0) return 0;
  const sorted = values.toSorted((a, b) => a - b);
  const rank = Math.min(sorted.length - 1, Math.max(0, Math.ceil(fraction * sorted.length) - 1));
  return sorted[rank] ?? 0;
}
