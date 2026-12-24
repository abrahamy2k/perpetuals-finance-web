// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { readFileSync } from "node:fs";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { DEFAULT_LAB } from "@/glass/labConfig";
import { GlassLab } from "./GlassLab";
import { LeverageLab } from "./LeverageLab";

// The font is loaded by the framework, which is not here.
vi.mock("@/app/fonts", () => ({ archivo: { style: { fontFamily: "Archivo" } } }));

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  // Reduce Motion on: a key lands in one frame.
  window.matchMedia = (query: string) =>
    ({ matches: query.includes("reduced-motion"), media: query, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList;
});
afterEach(cleanup);

describe("the studies", () => {
  it("show the venue's prices and limits, as saved", () => {
    render(<LeverageLab symbol="SOL-USD" />);
    expect(screen.getByText("Long · $57.33")).toBeTruthy();
    expect(screen.getByText("17.9% to liquidation at $47.05")).toBeTruthy();
    expect(screen.getAllByRole("link", { hidden: true }).map((link) => link.textContent)).toEqual(["SOL, max 20X", "BTC, max 40X"]);
    const ruler = screen.getByRole("slider", { name: "Leverage" });
    expect(ruler.getAttribute("aria-valuemax")).toBe("20");
    // Under the venue's rules a long at 1X has no liquidation price.
    fireEvent.keyDown(ruler, { key: "Home" });
    expect(ruler.getAttribute("aria-valuetext")).toBe("1X. No liquidation price. No warning.");
    expect(document.querySelector("dialog [data-meter-state]")?.parentElement?.textContent).toBe("100%to liquidation");
    cleanup();
    render(<LeverageLab symbol="BTC-USD" />);
    expect(screen.getByRole("slider", { name: "Leverage" }).getAttribute("aria-valuemax")).toBe("40");
  });

  it("say which day the prices are from", () => {
    expect(renderToString(<GlassLab initial={DEFAULT_LAB} showControls={false} />).replaceAll("<!-- -->", "")).toContain("Prices of 22 December 2026, moved by a script.");
  });

  it("do not read the fixed table of the tests", () => {
    for (const file of ["GlassLab", "LeverageLab"]) expect(readFileSync(`src/components/lab/${file}.tsx`, "utf8")).not.toContain("core/demoData");
  });
});
