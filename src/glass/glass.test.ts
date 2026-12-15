import { describe, expect, it } from "vitest";
import { adaptStrength, contrastRatio, meanLuminance, relativeLuminance } from "./adaptive";
import { displacementMap } from "./displacementMap";
import { FrameStats, percentile } from "./frameStats";
import { layoutSpecimen, roundedRectDistance, smoothMin } from "./geometry";
import type { Capabilities } from "./renderers";
import { availability, isChromium, resolveRenderer } from "./renderers";

const ALL: Capabilities = { webgl2: true, backdropFilter: true, svgBackdropFilter: true };
const SAFARI: Capabilities = { webgl2: true, backdropFilter: true, svgBackdropFilter: false };
const BARE: Capabilities = { webgl2: false, backdropFilter: false, svgBackdropFilter: false };

describe("renderer ladder", () => {
  it("auto takes the best rung available", () => {
    expect(resolveRenderer("auto", ALL, false).renderer).toBe("lens");
    expect(resolveRenderer("auto", { ...SAFARI, webgl2: false }, false).renderer).toBe("frost");
    expect(resolveRenderer("auto", BARE, false).renderer).toBe("solid");
  });

  it("drops a refused request one rung and says why", () => {
    const result = resolveRenderer("displacement", SAFARI, false);
    expect(result.renderer).toBe("frost");
    expect(result.note).toContain("Only Chromium");
  });

  it("Reduce Transparency always gives the solid surface", () => {
    expect(resolveRenderer("lens", ALL, true)).toEqual({
      renderer: "solid",
      note: "Reduce Transparency is on, so every surface is solid.",
    });
    expect(resolveRenderer("auto", ALL, true)).toEqual({ renderer: "solid" });
  });

  it("solid is always available", () => {
    expect(availability("solid", BARE)).toEqual({ available: true });
  });

  it("recognises Chromium from client hints or the user agent", () => {
    expect(isChromium([{ brand: "Chromium" }, { brand: "Google Chrome" }], "")).toBe(true);
    expect(isChromium([{ brand: "Not A Brand" }], "")).toBe(false);
    const safari = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";
    const firefox = "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0";
    const chrome = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
    expect(isChromium(undefined, safari)).toBe(false);
    expect(isChromium(undefined, firefox)).toBe(false);
    expect(isChromium(undefined, chrome)).toBe(true);
  });
});

describe("geometry", () => {
  it("measures distance to a rounded rectangle", () => {
    const box = { x: 0, y: 0, width: 100, height: 40, radius: 20 };
    expect(roundedRectDistance(50, 20, box)).toBeCloseTo(-20);
    expect(roundedRectDistance(50, 0, box)).toBeCloseTo(0);
    expect(roundedRectDistance(50, -10, box)).toBeCloseTo(10);
  });

  it("smooth minimum bridges close shapes and leaves far ones alone", () => {
    expect(smoothMin(10, 30, 8)).toBe(10);
    expect(smoothMin(10, 10, 8)).toBeLessThan(10);
  });

  it("merges the button into the end of the pill", () => {
    const [bar, apart] = layoutSpecimen("controls", 402, 640, 0);
    const [, merged] = layoutSpecimen("controls", 402, 640, 1);
    if (!bar || !apart || !merged) throw new Error("missing shapes");
    expect(apart.x).toBeGreaterThan(bar.x + bar.width);
    expect(merged.x + merged.width).toBe(bar.x + bar.width);
    expect(merged.opacity).toBe(0);
  });

  it("fits the 390 wide stage with 16 pixel margins", () => {
    const [bar, button] = layoutSpecimen("controls", 358, 600, 0);
    if (!bar || !button) throw new Error("missing shapes");
    expect(button.x + button.width).toBeLessThanOrEqual(358 - 16);
    expect(bar.height).toBe(64);
  });

  it("insets the sheet and hides its lower corners below the stage", () => {
    const [sheet] = layoutSpecimen("sheet", 402, 640, 0);
    if (!sheet) throw new Error("missing sheet");
    expect(sheet.x).toBe(8);
    expect(sheet.y + sheet.height).toBeGreaterThan(640);
  });
});

describe("displacement map", () => {
  const map = displacementMap({ width: 120, height: 60, radius: 30, bezel: 14 });
  const pixel = (x: number, y: number) => [map[(y * 120 + x) * 4], map[(y * 120 + x) * 4 + 1]];

  it("is neutral in the flat centre", () => {
    expect(pixel(60, 30)).toEqual([128, 128]);
  });

  it("pushes outward at the rim", () => {
    const [left] = pixel(31, 30);
    const [right] = pixel(88, 30);
    const [, top] = pixel(60, 0);
    expect(left).toBe(128);
    expect(right).toBe(128);
    expect(top ?? 128).toBeLessThan(128);
    const [, bottom] = pixel(60, 59);
    expect(bottom ?? 128).toBeGreaterThan(128);
  });
});

describe("frame stats", () => {
  it("reports percentiles and long frames", () => {
    const stats = new FrameStats(10);
    for (const value of [16, 16, 17, 16, 33, 16, 17, 16, 16, 50]) stats.add(value, 2);
    const summary = stats.summary();
    expect(summary.p50).toBe(16);
    expect(summary.p95).toBe(50);
    expect(summary.longFrameShare).toBeCloseTo(0.2);
    expect(summary.workP50).toBe(2);
  });

  it("keeps a bounded window", () => {
    const stats = new FrameStats(3);
    for (const value of [10, 20, 30, 40]) stats.add(value, 0);
    expect(stats.summary().samples).toBe(3);
    expect(percentile([], 0.5)).toBe(0);
  });
});

describe("adaptive legibility", () => {
  it("computes WCAG luminance and contrast", () => {
    expect(relativeLuminance(255, 255, 255)).toBeCloseTo(1);
    expect(contrastRatio(1, 0)).toBeCloseTo(21);
    expect(meanLuminance([255, 255, 255, 255, 0, 0, 0, 255])).toBeCloseTo(0.5);
  });

  it("stays off over the dark canvas and rises over bright content", () => {
    const canvas = relativeLuminance(0x02, 0x0f, 0x1a);
    expect(adaptStrength(canvas)).toBe(0);
    expect(adaptStrength(0.9)).toBe(1);
    expect(adaptStrength(0.3)).toBeGreaterThan(0);
  });
});

describe("software renderer detection", async () => {
  const { isSoftwareRenderer } = await import("./detect");
  it("flags CPU renderers", () => {
    expect(isSoftwareRenderer("ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)")).toBe(true);
    expect(isSoftwareRenderer("llvmpipe (LLVM 15.0.7, 256 bits)")).toBe(true);
    expect(isSoftwareRenderer("Apple GPU")).toBe(false);
    expect(isSoftwareRenderer(undefined)).toBe(false);
  });
});

describe("lab configuration", async () => {
  const { parseLabConfig, DEFAULT_LAB } = await import("./labConfig");
  it("reads known values and ignores the rest", () => {
    expect(parseLabConfig({})).toEqual(DEFAULT_LAB);
    const config = parseLabConfig({ renderer: "displacement", specimen: "sheet", variant: "tinted", rt: "1", rm: "0", stress: "1" });
    expect(config.renderer).toBe("displacement");
    expect(config.specimen).toBe("sheet");
    expect(config.variant).toBe("tinted");
    expect(config.reduceTransparency).toBe(true);
    expect(config.reduceMotion).toBe(false);
    expect(config.stress).toBe(true);
    expect(parseLabConfig({ renderer: "webgpu", ambient: ["danger", "neutral"] })).toMatchObject({ renderer: "auto", ambient: "danger" });
  });

  it("understands the case page aliases", () => {
    expect(parseLabConfig({ glass: "solid", motion: "reduce" })).toMatchObject({ reduceTransparency: true, reduceMotion: true });
    expect(parseLabConfig({ glass: "clear" })).toMatchObject({ variant: "clear", reduceTransparency: undefined });
  });
});
