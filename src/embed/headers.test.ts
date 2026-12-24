import { existsSync, readdirSync } from "node:fs";
import { unstable_getResponseFromNextConfig } from "next/experimental/testing/server";
import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";
import { contentSecurityPolicy } from "./policy";

/** What the host sends with a path, from the real rules in next.config.ts. */
async function headersFor(path: string): Promise<Headers> {
  const response = await unstable_getResponseFromNextConfig({ url: `https://demo.example${path}`, nextConfig });
  return response.headers;
}

const SHORT = "public, max-age=300, stale-while-revalidate=86400";
const WEEK = "public, max-age=604800, stale-while-revalidate=2592000";
const FOREVER = "public, max-age=31536000, immutable";

describe("headers of the case page files", () => {
  it.each([
    ["/case/case.css", SHORT],
    ["/case/case.js", SHORT],
    ["/case/media/leverage-loop.webm", WEEK],
    ["/case/img/og.jpg", WEEK],
    ["/case/fonts/archivo-case.woff2", FOREVER],
  ])("%s is there, is cached as its kind and keeps the site's own headers", async (path, cache) => {
    expect(existsSync(`public${path}`)).toBe(true);
    const headers = await headersFor(path);
    expect(headers.get("cache-control")).toBe(cache);
    expect(headers.get("x-content-type-options")).toBe("nosniff");
    expect(headers.get("content-security-policy")).toBe(contentSecurityPolicy());
  });

  it("lets another origin use the font, and nothing else", async () => {
    expect((await headersFor("/case/fonts/archivo-case.woff2")).get("access-control-allow-origin")).toBe("*");
    for (const path of ["/", "/demo", "/case/case.js", "/case/media/room.webp"]) {
      expect((await headersFor(path)).get("access-control-allow-origin")).toBeNull();
    }
  });

  it("leaves the caching of the demo to the framework", async () => {
    expect((await headersFor("/demo")).get("cache-control")).toBeNull();
  });

  it("each font travels with its licence", () => {
    expect(readdirSync("public/case/fonts").sort()).toEqual(["OFL-Manrope.txt", "OFL.txt", "archivo-case.woff2", "manrope-case.woff2"]);
  });
});
