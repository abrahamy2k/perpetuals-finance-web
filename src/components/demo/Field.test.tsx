// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Rgba } from "@/tokens/tokens";
import { color } from "@/tokens/tokens";
import { buildLens, lightMap, paintLens } from "@/glass/homeLens";
import { DemoApp } from "./DemoApp";

const css = readFileSync("src/app/globals.css", "utf8");
/** The declarations of a rule, by its whole selector: the first one, or the one after `from`. */
function rule(selector: string, from = ""): string {
  const start = css.indexOf(`${selector} {`, css.indexOf(from));
  return start < 0 ? "" : css.slice(start, css.indexOf("}", start));
}

let wide = false;
beforeEach(() => {
  wide = false;
  window.matchMedia = ((query: string) => ({
    matches: query.includes("min-width") && wide,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as never;
  window.scrollTo = () => {};
});
afterEach(cleanup);

const open = () => render(<DemoApp glass="auto" prices="saved" splash={false} feed="frozen" />);
const field = () => document.querySelector<HTMLElement>("[data-field]") as HTMLElement;
const drawn = () => field().outerHTML;
const tab = (name: string) => fireEvent.click(within(screen.getByRole("navigation", { name: "Main" })).getByRole("button", { name }));

describe("the field stands still", () => {
  it.each([false, true])("is one, and outside everything that scrolls (in the column: %s)", (framed) => {
    wide = framed;
    open();
    expect(document.querySelectorAll("[data-field]")).toHaveLength(1);
    expect(field().closest(".demo-frame, .demo-screen, main, .demo-rail")).toBeNull();
    // No screen has a field of its own to carry with it: only the slices, which are laid over this one.
    for (const image of document.querySelectorAll('.demo-screen img[src*="bg-home"]')) expect(image.closest("[data-field-slice]")).not.toBeNull();
  });

  it("does not change when Home scrolls, when the rewards move sideways or when the tab changes", () => {
    open();
    const before = field();
    const looks = drawn();
    Object.defineProperty(window, "scrollY", { value: 600, configurable: true });
    fireEvent.scroll(window);
    expect(drawn()).toBe(looks);
    const rail = screen.getByRole("group", { name: "Rewards" });
    rail.scrollLeft = 300;
    fireEvent.scroll(rail);
    expect(drawn()).toBe(looks);
    for (const name of ["Markets", "Positions", "Wallet", "Home"]) {
      tab(name);
      expect(field()).toBe(before);
      expect(drawn()).toBe(looks);
    }
  });

  it("is fixed to the viewport, at the height it has with the bars of a phone's browser hidden", () => {
    expect(rule(".demo-field")).toMatch(/position: fixed;[^]*height: 100lvh;/);
    expect(rule(":root", "The field (Field.tsx)")).toContain("--field-height: max(100lvh, ");
    // In the column: against the column, which does not scroll, and not against the frame, which does.
    expect(rule(".demo-column", "@media (min-width: 1100px)")).toMatch(/position: relative;/);
    expect(rule(".demo-column", "@media (min-width: 1100px)")).not.toMatch(/overflow|transform/);
    expect(rule(".demo-field", "@media (min-width: 1100px)")).toContain("position: absolute;");
  });

  it("is seen by the rewards all the way: they change size and never opacity", () => {
    const start = css.indexOf("@keyframes demo-slide-depth");
    expect(css.slice(start, css.indexOf("\n}", start))).not.toContain("opacity");
  });
});

/** The pixels of an 8 bit RGBA image, not interlaced: what the field is. */
function pixels(path: string): Uint8Array {
  const file = readFileSync(path);
  const width = file.readUInt32BE(16);
  const height = file.readUInt32BE(20);
  expect([...file.subarray(24, 29)]).toEqual([8, 6, 0, 0, 0]);
  const parts: Buffer[] = [];
  for (let at = 8; at < file.length; at += 12 + file.readUInt32BE(at)) {
    if (file.toString("latin1", at + 4, at + 8) === "IDAT") parts.push(file.subarray(at + 8, at + 8 + file.readUInt32BE(at)));
  }
  const raw = inflateSync(Buffer.concat(parts));
  const line = width * 4;
  const out = new Uint8Array(line * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (line + 1)];
    for (let x = 0; x < line; x += 1) {
      const at = y * line + x;
      const left = x >= 4 ? (out[at - 4] ?? 0) : 0;
      const up = y > 0 ? (out[at - line] ?? 0) : 0;
      const corner = x >= 4 && y > 0 ? (out[at - line - 4] ?? 0) : 0;
      const guess = left + up - corner;
      const [a, b, c] = [Math.abs(guess - left), Math.abs(guess - up), Math.abs(guess - corner)];
      const paeth = a <= b && a <= c ? left : b <= c ? up : corner;
      const from = [0, left, up, (left + up) >> 1, paeth][filter ?? 0] ?? 0;
      out[at] = (raw[y * (line + 1) + 1 + x] ?? 0) + from;
    }
  }
  return out;
}

type Colour = readonly [number, number, number];
const each = (colour: Colour, change: (value: number, index: 0 | 1 | 2) => number): Colour => [change(colour[0], 0), change(colour[1], 1), change(colour[2], 2)];
const unit = (value: number) => Math.min(1, Math.max(0, value));
/** `top` over `ground`. */
const over = (top: Colour, alpha: number, ground: Colour) => each(top, (value, index) => value * alpha + ground[index] * (1 - alpha));
const parse = (token: Rgba): Colour => each([1, 3, 5], (at) => Number.parseInt(token.hex.slice(at, at + 2), 16) / 255);
/** CSS `saturate()`. */
const saturate = ([r, g, b]: Colour, by: number): Colour =>
  each([0.213 * r + 0.715 * g + 0.072 * b, r, g], (_, index) => {
    const grey = 0.213 * r + 0.715 * g + 0.072 * b;
    return unit(grey + (([r, g, b][index] ?? 0) - grey) * by);
  });
const luminance = (colour: Colour) => {
  const [r, g, b] = each(colour, (value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const number = (text: string, pattern: RegExp) => {
  const found = pattern.exec(text)?.[1];
  if (found === undefined) throw new Error(`Not found: ${String(pattern)}`);
  return Number(found);
};

describe("text over the field, wherever the scroll leaves it", () => {
  const canvas = parse(color["bg-canvas"]);
  const light = rule(".demo-field-light");
  const strength = number(light, /opacity: ([\d.]+);/);
  const warmth = number(light, /saturate\(([\d.]+)\)/);
  const image = pixels("public/app/bg-home-top.png");
  /** Every colour the field has, once. */
  const grounds: Colour[] = [...new Set(new Uint32Array(image.buffer))].map((pixel) => {
    const at = (shift: number) => ((pixel >>> shift) & 255) / 255;
    return over(saturate([at(0), at(8), at(16)], warmth), at(24) * strength, canvas);
  });

  /** A card as globals.css paints it, with the wash it has behind its words. */
  function card(name: string, wash: number): (ground: Colour) => Colour {
    const rules = `${rule(name)}${rule("\n.demo-glass-card", " * A card over the field.")}`;
    const lift = number(rules, /--card-lift: ([\d.]+);/);
    const [r = 0, g = 0, b = 0, body = 0] = (/--card-body: rgba\(([^)]+)\)/.exec(rules)?.[1] ?? "").split(",").map(Number);
    const richness = number(rules, /saturate\(([\d.]+)\)/);
    return (ground) => {
      const seen = saturate(each(ground, (value) => unit(value * lift)), richness);
      return over([1, 1, 1], wash, over([r / 255, g / 255, b / 255], body, seen));
    };
  }

  const lowest = (token: Rgba, surface: (ground: Colour) => Colour = (ground) => ground) =>
    grounds.reduce((least, ground) => {
      const behind = surface(ground);
      const [a, b] = [luminance(over(parse(token), token.alpha, behind)), luminance(behind)];
      return Math.min(least, (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05));
    }, 21);

  it.each(["text-primary", "text-secondary", "text-muted", "text-gain", "text-loss", "risk-danger"] as const)("%s holds 4.5 at the brightest point of the field", (name) => {
    expect(lowest(color[name])).toBeGreaterThanOrEqual(4.5);
  });

  it.each([
    // The box of the words on each card, and where its ink is from globals.css.
    ["the ETH banner", "leading", { width: 370, height: 116, x: 16, y: 24, w: 214, h: 72 }],
    ["the rewards", "trailing", { width: 179, height: 88, x: 80, y: 18, w: 84, h: 52 }],
  ] as const)("secondary holds it on %s, wherever the card stops over the light", (_, words, box) => {
    const ink = /--lens-ink: linear-gradient\(90deg, (.+)\);/.exec(rule(words === "leading" ? "\n.demo-lens-card" : '.demo-lens-card[data-words="trailing"]'))?.[1] ?? "";
    const stops = [...ink.matchAll(/(transparent|rgba\([^)]*?([\d.]+)\)) (\d+)%/g)].map((stop) => ({ at: Number(stop[3]) / 100, opacity: Number(stop[2] ?? 0) }));
    expect(stops).toHaveLength(4);
    const inkAt = (at: number) => {
      const next = stops.findIndex((stop) => stop.at >= at);
      const [a, b] = [stops[next - 1], stops[next]];
      if (!a || !b) return 0;
      return a.opacity + ((b.opacity - a.opacity) * (at - a.at)) / (b.at - a.at);
    };
    const light = lightMap(402, 650, image, canvas);
    const lens = buildLens(box.width, box.height, 0.5);
    const out = new Uint8ClampedArray(lens.columns * lens.rows * 4);
    let least = 21;
    for (const x of words === "leading" ? [16] : [-60, 16, 110, 206, 300]) {
      for (let y = 0; y <= 760; y += 20) {
        paintLens(lens, light, { x: -x, y: -y, width: 844 * (402 / 650), height: 844 }, canvas, out);
        for (let row = Math.floor(box.y / 2); row < (box.y + box.h) / 2; row += 1) {
          for (let column = Math.floor(box.x / 2); column < (box.x + box.w) / 2; column += 1) {
            const at = (row * lens.columns + column) * 4;
            const seen: Colour = [(out[at] ?? 0) / 255, (out[at + 1] ?? 0) / 255, (out[at + 2] ?? 0) / 255];
            const behind = over(canvas, inkAt((column + 0.5) / lens.columns), seen);
            const token = color["text-secondary"];
            least = Math.min(least, (luminance(over(parse(token), token.alpha, behind)) + 0.05) / (luminance(behind) + 0.05));
          }
        }
      }
    }
    expect(least).toBeGreaterThanOrEqual(4.5);
  });

  it.each(["text-secondary", "text-gain", "text-loss", "risk-danger"] as const)("%s holds it on a card, and on Home's risk line", (name) => {
    expect(lowest(color[name], card("\n.demo-glass-card", 0.02))).toBeGreaterThanOrEqual(4.5);
    expect(lowest(color[name], card(".demo-glass-navy", 0))).toBeGreaterThanOrEqual(4.5);
  });

  it("loss red would not hold it on a white wash, so the day's change has a dark chip", () => {
    const washed = (ground: Colour) => over([1, 1, 1], color["surface-glass"].alpha, ground);
    expect(lowest(color["text-loss"], washed)).toBeLessThan(4.5);
    expect(lowest(color["text-loss"], (ground) => over(canvas, 0.45, ground))).toBeGreaterThanOrEqual(4.5);
  });
});
