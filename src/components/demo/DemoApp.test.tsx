import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DemoApp } from "./DemoApp";

const text = (html: string) => html.replace(/<!-- -->/g, "").replace(/&#x27;/g, "'");

describe("demo shell", () => {
  it("says prices are live and the rest is simulated before any figure, and before connecting", () => {
    const html = text(renderToString(<DemoApp glass="auto" />));
    expect(html).toContain("Prices are live. Money, orders and positions are simulated.");
    expect(html).toContain("Opening the demo connects your browser to Hyperliquid's public prices. It has no link with Hyperliquid.");
    expect(html).toContain("The three open positions are examples, placed around the current price.");
    expect(html).toContain("Open the demo");
    expect(html).not.toMatch(/\$\d|\d%/);
    expect(html).not.toContain("Total equity");
  });

  it("names the saved prices, and the table as demo data", () => {
    expect(text(renderToString(<DemoApp glass="auto" prices="saved" />))).toContain("Example prices from 22 December 2026, moved by a script, not the market.");
    const table = text(renderToString(<DemoApp glass="auto" prices="table" />));
    expect(table).toContain("Every figure here is demo data. No real orders or funds exist.");
    expect(table).not.toMatch(/\$\d|\d%/);
  });

  it("passes the solid glass choice to the page", () => {
    expect(renderToString(<DemoApp glass="solid" />)).toContain('data-glass="solid"');
  });
});
