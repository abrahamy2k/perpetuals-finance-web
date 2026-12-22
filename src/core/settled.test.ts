import { describe, expect, it } from "vitest";
import { chartScale } from "./chartScale";
import { Decimal, exact, rounded, settled, whole } from "./decimal";
import { liquidationPrice as shownLiquidation, price as shownPrice, riskPercent } from "./format";
import { bufferLeft, distanceToLiquidation, liquidationPrice, moveToLiquidation, priceMove } from "./math";
import { RISK_RULE, assessRisk } from "./risk";
import { pricedTiers, venueLiquidation } from "./venueMargin";

/** Prices of every size the venue lists, with uneven digits: the last digit that is cut depends on them. */
const PRICES = Array.from({ length: 240 }, (_, i) => {
  const digits = 10_007 + i * 379;
  return new Decimal(digits).dividedBy(new Decimal(10).pow(i % 8)).toString();
});

/** The distance at open, as a fraction of whole numbers: `(2X − L) ÷ (L × (2X ∓ 1))` at leverage L under a maximum of X. */
const fraction = (leverage: number, maximum: number, long: boolean) => ({
  top: BigInt(2 * maximum - leverage),
  bottom: BigInt(leverage * (long ? 2 * maximum - 1 : 2 * maximum + 1)),
});
/** What it reads, worked out in whole numbers: down, to a tenth from 1% and to a hundredth under it. */
function reads({ top, bottom }: { top: bigint; bottom: bigint }): string {
  const places = top * 100n >= bottom ? 1 : 2;
  const steps = (top * 100n * 10n ** BigInt(places)) / bottom;
  const text = steps.toString().padStart(places + 1, "0");
  return `${text.slice(0, -places)}.${text.slice(-places)}%`;
}

describe("a value on a step shows that step", () => {
  it("reads 20.0% for a long at 3X under a maximum of 3X, at every price", () => {
    const tiers = pricedTiers([{ lowerBound: exact("0"), maxLeverage: 3 }]);
    for (const text of PRICES) {
      const mark = exact(text);
      const { price } = venueLiquidation("long", mark, whole(100), whole(300), tiers);
      const distance = distanceToLiquidation("long", mark, price);
      expect(riskPercent(distance), text).toBe("20.0%");
      expect(distance.equals(exact("0.2")), text).toBe(true);
    }
  });

  it("agrees with whole number arithmetic at every leverage, limit, side and price", () => {
    const wrong: string[] = [];
    for (const maximum of [3, 5, 10, 20, 25, 40]) {
      const tiers = pricedTiers([{ lowerBound: exact("0"), maxLeverage: maximum }]);
      for (let leverage = 1; leverage <= maximum; leverage += 1) {
        for (const direction of ["long", "short"] as const) {
          // A long at 1X has no price that liquidates it.
          if (leverage === 1 && direction === "long") continue;
          const known = fraction(leverage, maximum, direction === "long");
          for (const text of PRICES.slice(0, 60)) {
            const mark = exact(text);
            const { price } = venueLiquidation(direction, mark, whole(100), whole(100 * leverage), tiers);
            const distance = distanceToLiquidation(direction, mark, price);
            const { byDistance } = assessRisk({ distanceToLiquidation: distance, bufferLeft: whole(1) });
            const state = known.top * 50n < known.bottom ? "danger" : known.top * 20n < known.bottom ? "caution" : "safe";
            if (riskPercent(distance) !== reads(known) || byDistance !== state) {
              wrong.push(`${direction} ${leverage}X of ${maximum}X at ${text}: ${riskPercent(distance)} ${byDistance}, not ${reads(known)} ${state}`);
            }
          }
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  it("keeps the buffer on its thresholds, and says the same on the chart", () => {
    for (const text of PRICES) {
      // Two thirds of the way from liquidation to an entry of three units: exactly a half, a fifth and a third.
      const unit = exact(text).dividedBy(3);
      const [liquidation, entry] = [unit.times(7), unit.times(10)];
      for (const [share, value] of [["1.5", "0.5"], ["0.6", "0.2"]] as const) {
        const mark = liquidation.plus(unit.times(share));
        expect(bufferLeft("long", entry, mark, liquidation).equals(exact(value)), text).toBe(true);
      }
      const mark = unit.times(10);
      const label = chartScale(mark, mark.times("1.01"), mark, unit.times(8), mark, "long").edgeLabel;
      expect(label, text).toContain(" 20.0% below");
    }
  });

  it("lifts nothing that is truly under a step", () => {
    const under = exact("0.2").minus("0.0000000000000001");
    expect(riskPercent(settled(under))).toBe("19.9%");
    expect(settled(exact("0.049999999999999")).lessThan(RISK_RULE.distanceCautionBelow)).toBe(true);
    expect(settled(new Decimal(2).dividedBy(3)).toString()).toBe("0.66666666666666666667");
  });

  it("settles before it rounds, so a half that was cut still rounds up", () => {
    // 0.125 as a sixth of three quarters: kept as 0.12499999... it would round to 0.12.
    expect(rounded(exact("0.12499999999999999999999999999999999999"), 2).toString()).toBe("0.13");
    expect(rounded(exact("0.1249999999999999"), 2).toString()).toBe("0.12");
  });

  it("reads the fixed table's liquidation price on its exact cent, at every price, leverage and side", () => {
    const rate = exact("0.005");
    expect(shownLiquidation(liquidationPrice("short", exact("0.4800"), whole(70), whole(210), rate), "short")).toBe("$0.6376");
    const wrong: string[] = [];
    for (const text of [...PRICES, "0.4800", "0.36", "1.20", "187.01"]) {
      const places = text.split(".")[1]?.length ?? 0;
      const units = BigInt(text.replace(".", ""));
      for (const leverage of [2, 3, 6, 7, 9, 12, 15, 18, 25]) {
        for (const direction of ["long", "short"] as const) {
          // P × (1 ∓ (1/L − 1/200)), in whole numbers.
          const l = BigInt(leverage);
          const top = units * (direction === "long" ? 200n * l - 200n + l : 200n * l + 200n - l);
          const bottom = 200n * l * 10n ** BigInt(places);
          const shown = shownLiquidation(liquidationPrice(direction, exact(text), whole(70), whole(70 * leverage), rate), direction).replace(/[$,]/g, "");
          const scale = 10n ** BigInt(shown.split(".")[1]?.length ?? 0);
          // Towards the mark: up on a long, down on a short.
          const steps = direction === "long" ? (top * scale + bottom - 1n) / bottom : (top * scale) / bottom;
          if (BigInt(shown.replace(".", "")) !== steps) wrong.push(`${direction} ${leverage}X at ${text}: ${shown}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  it("settles in the formats too, for a value that comes from anywhere else", () => {
    const third = new Decimal(1).dividedBy(3);
    for (const [near, percent, up, down] of [
      [third.times("0.6"), "20.0%", "$0.2000", "$0.2000"],
      [third.times("0.03"), "1.0%", "$0.010000", "$0.010000"],
    ] as const) {
      expect(riskPercent(near)).toBe(percent);
      expect(shownLiquidation(near, "long")).toBe(up);
      expect(shownLiquidation(near, "short")).toBe(down);
    }
    // A hair under a dollar is a dollar, with a dollar's decimals.
    expect(shownLiquidation(third.times(3), "short")).toBe("$1.00");
    expect(shownPrice(exact("0.99994"))).toBe("$0.9999");
  });

  it("keeps the thresholds of a new order exact: the remembered leverage and the 0.50% move", () => {
    // 1/L − mmr is exactly 5% at 18X with this rate: Safe, not a hair under.
    const rate = new Decimal(1).dividedBy(18).minus("0.05");
    expect(moveToLiquidation(18, rate).equals(exact("0.05"))).toBe(true);
    for (const text of PRICES) {
      const reviewed = exact(text).dividedBy(3);
      expect(priceMove(reviewed, reviewed.times("1.005")).equals(exact("0.005")), text).toBe(true);
    }
  });
});
