import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, embedOptions, heightMessage, isAllowedParentOrigin, parseParentMessage } from "./policy";

describe("embed policy", () => {
  it("lists the portfolio and Webflow origins in frame-ancestors", () => {
    expect(contentSecurityPolicy()).toBe(
      "frame-ancestors 'self' https://abrahamux.com https://www.abrahamux.com https://*.webflow.io https://*.canvas.webflow.com https://webflow.com https://*.design.webflow.com; connect-src 'self' https://api.hyperliquid.xyz wss://api.hyperliquid.xyz",
    );
  });

  it.each([
    ["https://abrahamux.com", true],
    ["https://www.abrahamux.com", true],
    ["https://abrahamux.webflow.io", true],
    ["https://abrahamux.canvas.webflow.com", true],
    ["https://webflow.com", true],
    ["https://abrahamux.design.webflow.com", true],
    ["https://evil.webflow.com", false],
    ["https://webflow.io", false],
    ["http://abrahamux.com", false],
    ["https://abrahamux.com.evil.example", false],
    ["https://evilabrahamux.com", false],
    ["https://abrahamux.com:8443", false],
    ["null", false],
  ])("%s allowed: %s", (origin, expected) => {
    expect(isAllowedParentOrigin(origin)).toBe(expected);
  });

  it("builds a versioned height message", () => {
    expect(heightMessage(812.2, "/lab/glass")).toEqual({
      source: "perpetuals-web",
      version: 1,
      type: "pf:height",
      height: 813,
      path: "/lab/glass",
    });
  });

  it("accepts only the parent messages in the contract", () => {
    expect(parseParentMessage({ type: "pf:pause" })).toEqual({ type: "pf:pause" });
    expect(parseParentMessage({ type: "pf:glass", value: "solid" })).toEqual({ type: "pf:glass", value: "solid" });
    expect(parseParentMessage({ type: "pf:glass", value: "neon" })).toBeUndefined();
    expect(parseParentMessage("pf:pause")).toBeUndefined();
    expect(parseParentMessage(null)).toBeUndefined();
  });

  it("reads embed parameters", () => {
    expect(embedOptions(new URLSearchParams("embed=1&controls=0"))).toEqual({ embed: true, controls: false });
    expect(embedOptions(new URLSearchParams(""))).toEqual({ embed: false, controls: true });
  });
});
