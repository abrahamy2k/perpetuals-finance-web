import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FakeTransport } from "@/core/live/testing";
import { DemoApp } from "./DemoApp";
import { showsSplash } from "./feedMode";

describe("the first screen, as the server sends it", () => {
  it("is the splash: the field and the mark, the product's name for a screen reader, no figure and no button", () => {
    const html = renderToString(<DemoApp glass="auto" />);
    expect(html).toContain('src="/app/splash-field.webp"');
    expect(html).toContain("/app/splash-field-2x.webp 2x, /app/splash-field-3x.webp 3x");
    expect(html).toContain('src="/app/splash-logo.webp"');
    expect(html).toContain("/app/splash-logo-2x.webp 2x, /app/splash-logo-3x.webp 3x");
    expect(html.match(/<img[^>]*alt=""[^>]*width="402"[^>]*height="874"/g)).toHaveLength(2);
    expect(html).toContain('<h1 class="sr-only">Perpetuals Finance</h1>');
    expect(html).not.toMatch(/\$\d|\d%/);
    expect(html).not.toContain("<button");
    expect(html).not.toContain("Total equity");
  });

  it("asks nobody for anything: no request before the app is on screen", () => {
    const transport = new FakeTransport();
    renderToString(<DemoApp glass="auto" transport={transport} />);
    expect(transport.infoRequests).toHaveLength(0);
    expect(transport.sockets).toHaveLength(0);
  });

  it("is the same splash on scripted prices, and nothing at all on a link that names a state", () => {
    expect(renderToString(<DemoApp glass="auto" prices="saved" />)).toContain("data-splash");
    const straight = renderToString(<DemoApp glass="auto" prices="table" splash={false} />);
    expect(straight).not.toContain("data-splash");
    expect(straight).not.toMatch(/\$\d/);
  });

  it("passes the solid glass choice to the page", () => {
    expect(renderToString(<DemoApp glass="solid" />)).toContain('data-glass="solid"');
  });
});

describe("which links open on the splash", () => {
  it("every visit does, with live prices or scripted ones", () => {
    expect(showsSplash({})).toBe(true);
    expect(showsSplash({ prices: "snapshot" })).toBe(true);
    expect(showsSplash({ prices: "table", glass: "solid" })).toBe(true);
  });

  it("a link that names a state does not, unless it asks", () => {
    expect(showsSplash({ feed: "frozen" })).toBe(false);
    expect(showsSplash({ prices: "snapshot", feed: "frozen" })).toBe(false);
    expect(showsSplash({ order: "rejected", splash: "1" })).toBe(true);
  });
});
