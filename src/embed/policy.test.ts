import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, embedOptions, isAllowedParentOrigin, resizeMessage } from "./policy";

describe("embed policy", () => {
  it("lists the portfolio and Webflow origins in frame-ancestors", () => {
    expect(contentSecurityPolicy()).toBe(
      "frame-ancestors 'self' https://abrahamux.com https://www.abrahamux.com https://*.webflow.io https://*.canvas.webflow.com",
    );
  });

  it.each([
    ["https://abrahamux.com", true],
    ["https://www.abrahamux.com", true],
    ["https://abrahamux.webflow.io", true],
    ["https://abrahamux.canvas.webflow.com", true],
    ["https://webflow.io", false],
    ["http://abrahamux.com", false],
    ["https://abrahamux.com.evil.example", false],
    ["https://evilabrahamux.com", false],
    ["https://abrahamux.com:8443", false],
    ["null", false],
  ])("%s allowed: %s", (origin, expected) => {
    expect(isAllowedParentOrigin(origin)).toBe(expected);
  });

  it("builds a versioned resize message", () => {
    expect(resizeMessage(812.2, "/lab/glass")).toEqual({
      source: "perpetuals-web",
      type: "resize",
      version: 1,
      height: 813,
      path: "/lab/glass",
    });
  });

  it("reads embed parameters", () => {
    expect(embedOptions(new URLSearchParams("embed=1&controls=0"))).toEqual({ embed: true, controls: false });
    expect(embedOptions(new URLSearchParams(""))).toEqual({ embed: false, controls: true });
  });
});
