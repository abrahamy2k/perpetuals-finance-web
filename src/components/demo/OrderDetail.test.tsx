// @vitest-environment jsdom
import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { bannerText, button, endVisit, restLimit, setUpVisit, sheet, tap, visit, wait } from "./testkit";

/** A limit that rests has a screen of its own: what it would open, and where that would be liquidated. */

beforeEach(setUpVisit);
afterEach(endVisit);

const rows = () => [...document.querySelectorAll("main dl > div")].map((row) => [...row.children].map((cell) => cell.textContent).join(": "));
const open = () => tap(/^Limit long · SOL-USD 5X/);

describe("a resting order", () => {
  it("opens from its row, says where it would be liquidated, and Back returns to Positions", () => {
    visit();
    restLimit("SOL", "180");
    expect(screen.getByText("At $180.00 · Margin $70.00")).toBeTruthy();
    open();
    expect(screen.getByText("Long · 5X · At $180.00")).toBeTruthy();
    expect(rows()).toEqual(["Margin: $70.00", "Size: $350.00", "Liquidation if it opens: $144.90 · 19.5% below", "Fee: $0.18"]);
    expect(document.querySelector("[data-distance-reading]")).toBeNull();
    tap("Back");
    expect(screen.getByRole("heading", { level: 1, name: "Positions" })).toBeTruthy();
  });

  it("is cancelled from there after the same question, and goes back", () => {
    visit();
    restLimit("SOL", "180");
    open();
    tap("Cancel order");
    expect(sheet().getByText("Cancel this order?")).toBeTruthy();
    tap("Keep");
    expect(rows()).toHaveLength(4);
    tap("Cancel order");
    tap("Cancel order");
    wait(100);
    expect(screen.getByRole("heading", { level: 1, name: "Positions" })).toBeTruthy();
    expect(bannerText()).toBe("Order cancelled. $70.00 back to available.");
    expect(screen.queryByRole("heading", { name: "Orders" })).toBeNull();
  });

  it("goes on as the position it became when it fills under the person", () => {
    visit({ move: { symbol: "SOL-USD", price: "179.90", afterMs: 20_000 } });
    restLimit("SOL", "180");
    open();
    wait(20_000);
    expect(screen.getByRole("region", { name: "Distance to liquidation" })).toBeTruthy();
    expect(within(document.querySelector("footer") as HTMLElement).getByRole("button", { name: "Add margin" })).toBeTruthy();
    expect(button("Back")).toBeTruthy();
  });
});
