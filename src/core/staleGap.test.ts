import { describe, expect, it } from "vitest";
import { exact } from "./decimal";
import type { GapCandle, StaleGap } from "./staleGap";
import { liquidationDuringGap } from "./staleGap";

const MINUTE = 60_000;
const START = Date.UTC(2026, 11, 16, 14, 0);

function candle(minute: number, low: string, high: string): GapCandle {
  return { openTime: START + minute * MINUTE, closeTime: START + (minute + 1) * MINUTE - 1, low: exact(low), high: exact(high) };
}

function gap(candles: GapCandle[], mark: string, minutes = 5): StaleGap {
  return { staleSince: START, restoredAt: START + minutes * MINUTE, firstRestoredMark: exact(mark), candles };
}

// The demo SOL long (liquidation 146.832, shown $146.84) and ETH short (4,207.5375, shown $4,207.53).
const SOL_LIQ = exact("146.832");
const ETH_LIQ = exact("4207.5375");

describe("liquidation during a Stale gap", () => {
  it("liquidates a long at its liquidation price when a candle low crossed, even if the mark came back", () => {
    const outcome = liquidationDuringGap("long", SOL_LIQ, gap([candle(0, "150.10", "152.00"), candle(2, "146.50", "149.00")], "151.20"));
    expect(outcome).toEqual({ liquidated: true, price: SOL_LIQ, at: START + 2 * MINUTE, basis: "candle" });
  });

  it("liquidates a short when a candle high crossed", () => {
    const outcome = liquidationDuringGap("short", ETH_LIQ, gap([candle(1, "4100.00", "4210.00")], "4150.00"));
    expect(outcome).toEqual({ liquidated: true, price: ETH_LIQ, at: START + MINUTE, basis: "candle" });
  });

  it("counts a candle that touches the line exactly", () => {
    expect(liquidationDuringGap("long", SOL_LIQ, gap([candle(3, "146.832", "148.00")], "150.00")).liquidated).toBe(true);
    expect(liquidationDuringGap("short", ETH_LIQ, gap([candle(3, "4150.00", "4207.5375")], "4150.00")).liquidated).toBe(true);
  });

  it("keeps the position when no candle crossed and the restored mark is on the safe side", () => {
    expect(liquidationDuringGap("long", SOL_LIQ, gap([candle(0, "147.00", "152.00")], "150.00"))).toEqual({ liquidated: false });
    expect(liquidationDuringGap("short", ETH_LIQ, gap([candle(0, "4100.00", "4200.00")], "4150.00"))).toEqual({ liquidated: false });
  });

  it("judges on the first restored mark alone when no candles are available", () => {
    expect(liquidationDuringGap("long", SOL_LIQ, gap([], "146.00"))).toEqual({
      liquidated: true,
      price: SOL_LIQ,
      at: START + 5 * MINUTE,
      basis: "restoredMark",
    });
    expect(liquidationDuringGap("long", SOL_LIQ, gap([], "147.00"))).toEqual({ liquidated: false });
    expect(liquidationDuringGap("short", ETH_LIQ, gap([], "4207.54")).liquidated).toBe(true);
  });

  it("takes the earliest crossing candle, whatever the order they arrive in", () => {
    const outcome = liquidationDuringGap("long", SOL_LIQ, gap([candle(4, "140.00", "150.00"), candle(1, "146.00", "150.00")], "149.00"));
    expect(outcome.liquidated && outcome.at).toBe(START + MINUTE);
  });

  it("ignores candles outside the gap and clamps a candle that began before it", () => {
    const before = candle(-3, "120.00", "150.00");
    expect(liquidationDuringGap("long", SOL_LIQ, gap([before], "150.00")).liquidated).toBe(false);
    const straddling: GapCandle = {
      openTime: START - 30_000,
      closeTime: START + 29_999,
      low: exact("146.00"),
      high: exact("150.00"),
    };
    const outcome = liquidationDuringGap("long", SOL_LIQ, gap([straddling], "150.00"));
    expect(outcome.liquidated && outcome.at).toBe(START);
  });

  it("refuses a gap that ends before it starts", () => {
    expect(() =>
      liquidationDuringGap("long", SOL_LIQ, { ...gap([], "150.00"), restoredAt: START - 1 }),
    ).toThrow();
  });
});
