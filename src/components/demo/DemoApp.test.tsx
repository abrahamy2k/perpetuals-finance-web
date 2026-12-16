import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DemoApp } from "./DemoApp";

describe("demo shell", () => {
  it("says demo data and simulated funds before any figure is shown", () => {
    const html = renderToString(<DemoApp glass="auto" />);
    expect(html).toContain("demo data with simulated funds");
    expect(html).toContain("Open the demo");
    expect(html).not.toMatch(/\$\d/);
    expect(html).not.toContain("Total equity");
  });

  it("passes the solid glass choice to the page", () => {
    expect(renderToString(<DemoApp glass="solid" />)).toContain('data-glass="solid"');
  });
});
