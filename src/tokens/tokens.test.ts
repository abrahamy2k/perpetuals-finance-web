import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { color, cssColor, palette, radius, spacing, textStyles } from "./tokens";

const css = readFileSync(fileURLToPath(new URL("../app/globals.css", import.meta.url)), "utf8");

function declared(name: string): string | undefined {
  const match = new RegExp(`--${name}:\\s*([^;]+);`).exec(css);
  return match?.[1]?.trim();
}

describe("tokens", () => {
  it("every colour token is declared in CSS with the same value", () => {
    for (const [name, value] of Object.entries(color)) {
      expect(declared(`color-${name}`), name).toBe(cssColor(value));
    }
  });

  it("every radius token is declared in CSS with the same value", () => {
    for (const [name, value] of Object.entries(radius)) {
      expect(declared(`radius-${name}`), name).toBe(`${value}px`);
    }
  });

  it("spacing maps one to one to pixels", () => {
    expect(declared("spacing")).toBe("1px");
    expect(spacing).toEqual([2, 4, 8, 12, 16, 20, 24, 32, 40, 48]);
  });

  it("every text style is a utility with both Archivo axes", () => {
    for (const [name, style] of Object.entries(textStyles)) {
      const block = new RegExp(`@utility type-${name} \\{([^}]*)\\}`).exec(css)?.[1] ?? "";
      expect(block, name).toContain(`font-size: ${style.size}px;`);
      expect(block, name).toContain(`line-height: ${style.lineHeight}px;`);
      expect(block, name).toContain(`font-variation-settings: "wdth" ${style.width}, "wght" ${style.weight};`);
      expect(block.includes("tabular-nums"), name).toBe(style.tabular);
      expect(block.includes("uppercase"), name).toBe(style.uppercase);
    }
  });

  it("keeps display type at 64px or less", () => {
    for (const style of Object.values(textStyles)) expect(style.size).toBeLessThanOrEqual(64);
  });

  it("matches the Swift palette values", () => {
    expect(palette.ink950.hex).toBe("#020F1A");
    expect(palette.teal600.hex).toBe("#007A84");
    expect(palette.whiteA64.alpha).toBe(0.64);
    expect(palette.heat500.hex).toBe("#FF6A2B");
    expect(color["risk-danger"]).toBe(palette.heat500);
    expect(Object.keys(color)).toHaveLength(34);
  });
});
