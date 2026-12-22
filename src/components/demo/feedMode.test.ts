import { describe, expect, it } from "vitest";
import { isFeedMode, parseMove, parseMoveAfter, pricesFor } from "./feedMode";

describe("review fixtures in the address", () => {
  it("knows the feed modes, with the scripted walk as `walk`", () => {
    expect(["walk", "stale", "error", "frozen"].every((mode) => isFeedMode(mode))).toBe(true);
    expect(isFeedMode("live")).toBe(false);
  });

  it("moves one market after 6 s, or after the delay asked for", () => {
    expect(parseMove("DOGE-USD:0.2150")).toEqual({ symbol: "DOGE-USD", price: "0.2150", afterMs: 6_000 });
    expect(parseMove("DOGE-USD:0.2150", parseMoveAfter("0"))).toEqual({ symbol: "DOGE-USD", price: "0.2150", afterMs: 0 });
    expect(parseMove("doge:1")).toBeUndefined();
  });

  it("takes whole seconds from 0 to 60 for the delay", () => {
    expect(parseMoveAfter("0")).toBe(0);
    expect(parseMoveAfter("12")).toBe(12_000);
    expect(parseMoveAfter("61")).toBeUndefined();
    expect(parseMoveAfter("-1")).toBeUndefined();
    expect(parseMoveAfter("1.5")).toBeUndefined();
  });
});

describe("where the prices come from", () => {
  it("is live for every visitor, whatever only changes the look", () => {
    expect(pricesFor({})).toBe("live");
    expect(pricesFor({ glass: "solid", motion: "reduce", contrast: "more", embed: "1" })).toBe("live");
    expect(pricesFor({ prices: "anything" })).toBe("live");
  });

  it("is the fixed table on a review link, unless it asks for the saved prices", () => {
    for (const name of ["feed", "move", "moveAfter", "order", "close", "margin", "send", "add", "resolve", "resolveAfter", "while-away"]) {
      expect(pricesFor({ [name]: "x" }), name).toBe("table");
    }
    expect(pricesFor({ prices: "table" })).toBe("table");
    expect(pricesFor({ prices: "snapshot", feed: "frozen" })).toBe("saved");
  });
});
