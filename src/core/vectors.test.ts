import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { Decimal } from "./decimal";
import { exact } from "./decimal";
import * as Format from "./format";
import type { Separators } from "./format";
import { DemoPriceWalk } from "./priceWalk";
import { SeededGenerator } from "./seededGenerator";
import type { Direction } from "./types";
import vectors from "./vectors/test-vectors.json";

/**
 * Drives the TypeScript core from the vectors shared with the Swift core.
 * The vectors are generated from out/flows.md with the functions of the script
 * that verifies every figure in it, so they cannot drift from the spec unnoticed.
 */

const d = (text: unknown): Decimal => exact(String(text));
const direction = (value: unknown): Direction => (value === "short" ? "short" : "long");
const separators = (name: string): Separators => vectors.separators[name as keyof typeof vectors.separators];

describe("shared vectors file", () => {
  it("matches the copy next to the native project when it is present", () => {
    const shared = fileURLToPath(new URL("../../../shared/test-vectors.json", import.meta.url));
    if (!existsSync(shared)) return;
    expect(JSON.parse(readFileSync(shared, "utf8"))).toEqual(vectors);
  });

  it("is version 2", () => {
    expect(vectors.schema).toBe("perpetuals-finance/test-vectors");
    expect(vectors.version).toBe(2);
  });
});

describe("format", () => {
  const f = vectors.format;
  const plain: Array<[string, Array<{ id: string; input: string; expected: string }>, (v: Decimal) => string]> = [
    ["dollars", f.dollars, (v) => Format.dollars(v)],
    ["signedDollars", f.signedDollars, (v) => Format.signedDollars(v)],
    ["price", f.price, (v) => Format.price(v)],
    ["riskPercent", f.riskPercent, (v) => Format.riskPercent(v)],
    ["bufferPercent", f.bufferPercent, (v) => Format.bufferPercent(v)],
    ["signedPercent", f.signedPercent, (v) => Format.signedPercent(v)],
    ["percent", f.percent, (v) => Format.percent(v)],
    ["fundingPercent", f.fundingPercent, (v) => Format.fundingPercent(v)],
    ["compactDollars", f.compactDollars, (v) => Format.compactDollars(v)],
    ["effectiveLeverage", f.effectiveLeverage, (v) => Format.effectiveLeverage(v)],
  ];
  for (const [name, cases, formatter] of plain) {
    describe(name, () => {
      for (const c of cases) {
        it(`${c.id}: ${c.input} reads ${c.expected}`, () => expect(formatter(d(c.input))).toBe(c.expected));
      }
    });
  }

  describe("liquidationPrice", () => {
    for (const c of f.liquidationPrice) {
      it(`${c.id}: ${c.direction} ${c.input} reads ${c.expected}`, () =>
        expect(Format.liquidationPrice(d(c.input), direction(c.direction))).toBe(c.expected));
    }
  });

  describe("whole numbers and scales", () => {
    for (const c of f.leverage) it(c.id, () => expect(Format.leverage(c.input)).toBe(c.expected));
    for (const c of f.quantity) it(c.id, () => expect(Format.quantity(d(c.input), c.asset)).toBe(c.expected));
    for (const c of f.priceScale) it(c.id, () => expect(Format.priceScale(d(c.input))).toBe(c.expected));
  });

  describe("region separators", () => {
    const formatters: Record<string, (v: Decimal, extra: readonly string[], s: Separators) => string> = {
      dollars: (v, _, s) => Format.dollars(v, s),
      signedDollars: (v, _, s) => Format.signedDollars(v, s),
      price: (v, _, s) => Format.price(v, s),
      liquidationPrice: (v, extra, s) => Format.liquidationPrice(v, direction(extra[0]), s),
      riskPercent: (v, _, s) => Format.riskPercent(v, s),
      signedPercent: (v, _, s) => Format.signedPercent(v, s),
      compactDollars: (v, _, s) => Format.compactDollars(v, s),
      quantity: (v, extra, s) => Format.quantity(v, extra[0] ?? "", s),
      effectiveLeverage: (v, _, s) => Format.effectiveLeverage(v, s),
      fundingPercent: (v, _, s) => Format.fundingPercent(v, s),
    };
    for (const c of f.separators) {
      it(`${c.id} reads ${c.expected}`, () => {
        const formatter = formatters[c.formatter];
        if (!formatter) throw new Error(`No formatter ${c.formatter}`);
        const extra = "extra" in c ? c.extra : [];
        expect(formatter(d(c.input), extra, separators(c.separators))).toBe(c.expected);
        expect(formatter(d(c.input), extra, Format.US_SEPARATORS)).toBe(c.expectedUS);
      });
    }
  });
});

describe("feed", () => {
  it(vectors.feed.splitMix64.id, () => {
    const generator = new SeededGenerator(BigInt(vectors.feed.splitMix64.seed));
    const values = vectors.feed.splitMix64.first.map(() => generator.next().toString());
    expect(values).toEqual(vectors.feed.splitMix64.first);
  });

  it(vectors.feed.priceWalk.id, () => {
    const walk = vectors.feed.priceWalk;
    const markets = walk.markets.map((m) => ({ symbol: m.symbol, price: d(m.price) }));
    const demo = new DemoPriceWalk(markets, BigInt(walk.seed), walk.maxStepBasisPoints);
    for (const expected of walk.steps) {
      const ticks = demo.next();
      expect(ticks.map((t) => ({ symbol: t.symbol, price: t.price.toFixed(), sequence: t.sequence }))).toEqual(
        expected.map((t) => ({ ...t, price: exact(t.price).toFixed() })),
      );
    }
  });
});
