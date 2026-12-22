import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { COIN_ICONS, COIN_TICKERS, coinIcon, coinMark } from "./coinIcons";
import { SPEC_DEMO_MARKETS } from "./demoData";

const publicDir = (path: string): string => fileURLToPath(new URL(`../../public${path}`, import.meta.url));
const sharedDir = (name: string): string => fileURLToPath(new URL(`../../../shared/icons/${name}`, import.meta.url));

describe("coin icons", () => {
  it("covers every market in the demo", () => {
    for (const market of SPEC_DEMO_MARKETS) {
      expect(COIN_TICKERS, market.baseAsset).toContain(market.baseAsset);
    }
  });

  it("serves a file for every ticker that has an icon, with the licence next to it", () => {
    for (const ticker of COIN_TICKERS) {
      const icon = COIN_ICONS[ticker];
      if (icon === null) continue;
      const svg = readFileSync(publicDir(icon.src), "utf8");
      expect(svg.startsWith("<svg"), ticker).toBe(true);
      expect(svg, ticker).toContain('viewBox="0 0 24 24"');
      expect(svg.toLowerCase(), ticker).not.toMatch(/<script|foreignobject|\shref=/);
    }
    expect(readFileSync(publicDir("/coins/LICENSE"), "utf8")).toContain("MIT License");
    expect(existsSync(publicDir("/coins/SOURCES.md"))).toBe(true);
  });

  it("lists PENGU as missing instead of drawing it", () => {
    expect(COIN_ICONS.PENGU).toBeNull();
    expect(coinIcon("PENGU")).toBeUndefined();
    expect(coinIcon("SOL")?.src).toBe("/coins/sol.svg");
    expect(coinIcon("NOPE")).toBeUndefined();
  });

  it("gives PENGU a neutral monogram and every other market its icon", () => {
    const missing = new Set(["PENGU"]);
    expect(coinMark("PENGU")).toEqual({ kind: "monogram", letter: "P" });
    expect(coinMark("BTC")).toEqual({ kind: "icon", icon: COIN_ICONS.BTC });
    for (const market of SPEC_DEMO_MARKETS) {
      expect(coinMark(market.baseAsset).kind, market.baseAsset).toBe(missing.has(market.baseAsset) ? "monogram" : "icon");
    }
  });

  it("draws USDC, the collateral, with its licensed mark", () => {
    expect(coinMark("USDC")).toEqual({ kind: "icon", icon: { src: "/coins/usdc.svg", licence: "MIT", source: "@web3icons/core@4.0.62" } });
    expect(readFileSync(publicDir("/coins/usdc.svg"), "utf8").startsWith("<svg")).toBe(true);
    expect(readFileSync(publicDir("/coins/usdc.svg"), "utf8")).toBe(existsSync(sharedDir("usdc.svg")) ? readFileSync(sharedDir("usdc.svg"), "utf8") : readFileSync(publicDir("/coins/usdc.svg"), "utf8"));
  });

  it("serves RENDER from the package's RNDR art", () => {
    expect(coinIcon("RENDER")?.src).toBe("/coins/rndr.svg");
  });

  it("draws every Top gainer and loser with its licensed icon, and drops the retired markets", () => {
    for (const ticker of ["SUI", "AVAX", "NEAR", "RENDER", "LDO", "TIA"]) {
      expect(coinMark(ticker).kind, ticker).toBe("icon");
    }
    expect(coinIcon("SUI")?.src).toBe("/coins/sui.svg");
    expect(coinIcon("NEAR")?.src).toBe("/coins/near.svg");
    expect(coinIcon("TIA")?.src).toBe("/coins/tia.svg");
    expect(coinIcon("AVAX")?.src).toBe("/coins/avax.svg");
    expect(coinIcon("LINK")?.src).toBe("/coins/link.svg");
    expect(coinIcon("LDO")?.src).toBe("/coins/ldo.svg");
    for (const retired of ["SKY", "PUMP", "RAY", "HIVE", "OM"]) {
      expect(COIN_TICKERS, retired).not.toContain(retired);
      expect(existsSync(publicDir(`/coins/${retired.toLowerCase()}.svg`)), retired).toBe(false);
    }
  });

  it("matches the copy next to the native project when it is present", () => {
    // The shared folder lives next to the native project; a checkout of this repository alone skips the check.
    if (!existsSync(sharedDir("LICENSE"))) return;
    for (const name of ["LICENSE", "SOURCES.md", ...COIN_TICKERS.flatMap((t) => (COIN_ICONS[t] ? [COIN_ICONS[t].src.replace("/coins/", "")] : []))]) {
      const shared = sharedDir(name);
      const served = publicDir(`/coins/${name}`);
      expect(existsSync(shared), name).toBe(existsSync(served));
      if (existsSync(shared)) expect(readFileSync(served, "utf8"), name).toBe(readFileSync(shared, "utf8"));
    }
  });
});
