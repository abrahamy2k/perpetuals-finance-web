import { describe, expect, it } from "vitest";
import type { DemoAccount } from "./account";
import { addMarginTo, applyMarks, closePosition, openPosition, placeLimit } from "./account";
import { exact, whole } from "./decimal";
import { DEMO_AVAILABLE, DEMO_POSITIONS, DEMO_RULES, SPEC_DEMO_MARKETS } from "./demoData";
import { shareText } from "./format";
import { closeCash, closedRow } from "./ledger";
import { closeEstimate, liquidationPriceOf, snapshot } from "./position";
import { SeededGenerator } from "./seededGenerator";
import type { AmountMode } from "./ticket";
import { evaluateTicket, orderPreview } from "./ticket";

/** Every amount in the account is whole cents: margin, available, what comes back, and so every total. */

const market = (symbol: string, price?: string) => {
  const found = SPEC_DEMO_MARKETS.find((m) => m.symbol === symbol);
  if (!found) throw new Error(symbol);
  return price ? { ...found, price: exact(price) } : found;
};
const order = (symbol: string, amount: string, leverage: number, amountMode: AmountMode = "margin", limit?: string) =>
  orderPreview(
    { market: market(symbol), direction: "long", kind: limit ? { type: "limit", price: exact(limit) } : { type: "market" }, amountMode, leverage, autoClose: {} },
    exact(amount),
    DEMO_RULES,
  );

describe("a size that is typed", () => {
  it("$200 at 3X takes $66.67 of margin, rounded up, and stays $200", () => {
    const preview = order("XRP-USD", "200", 3, "size");
    expect([preview.margin.toString(), preview.size.toString()]).toEqual(["66.67", "200"]);
    expect(order("XRP-USD", "350", 5, "size").margin.toString()).toBe("70");
  });

  it("is the size a limit opens with, not one worked out again from its margin", () => {
    const placed = placeLimit({ available: exact("100"), positions: [], orders: [] }, order("SOL-USD", "200", 3, "size", "180.00"), "o");
    const { account } = applyMarks(placed, new Map([["SOL-USD", exact("179.00")]]), DEMO_RULES, () => "p");
    expect([account.positions[0]?.size.toString(), account.positions[0]?.margin.toString()]).toEqual(["200", "66.67"]);
  });

  it("is never under the minimum by the cent it rounds up", () => {
    const state = evaluateTicket(
      { market: market("XRP-USD"), direction: "long", kind: { type: "market" }, amount: exact("29.99"), amountMode: "size", leverage: 3, autoClose: {} },
      exact("100"),
      DEMO_RULES,
    );
    expect(state.type).toBe("valid");
  });
});

describe("a part that is closed", () => {
  it("takes $17.50 of $70, then $26.25 of what is left, then $6.56, and liquidation does not move", () => {
    let account: DemoAccount = { available: exact("0"), positions: [DEMO_POSITIONS[0]!], orders: [] };
    const line = liquidationPriceOf(account.positions[0]!, DEMO_RULES).toFixed(8);
    for (const [share, taken] of [
      ["0.25", "17.5"],
      ["0.5", "26.25"],
      ["0.25", "6.56"],
    ] as const) {
      const [before] = account.positions;
      const sheet = closeEstimate(snapshot(before!, exact("187.01"), DEMO_RULES), exact(share), DEMO_RULES);
      const done = closePosition(account, before!.id, exact(share), exact("187.01"), DEMO_RULES);
      if (!done) throw new Error("not closed");
      const [after] = done.account.positions;
      expect(before!.margin.minus(after!.margin).toString()).toBe(taken);
      expect(liquidationPriceOf(after!, DEMO_RULES).toFixed(8)).toBe(line);
      // The sheet, the banner, the row and available are one figure.
      expect(sheet.returned.toString()).toBe(done.returned.toString());
      expect(closedRow(sheet.share, closeCash(before!, sheet, DEMO_RULES)).amount.toString()).toBe(done.returned.toString());
      expect(done.account.available.minus(account.available).toString()).toBe(done.returned.toString());
      account = done.account;
    }
  });

  it("is a cent at least, and is never called nothing or everything", () => {
    const sol = DEMO_POSITIONS[0]!;
    const least = closeEstimate(snapshot(sol, exact("187.01"), DEMO_RULES), exact("0.00001"), DEMO_RULES);
    expect(sol.margin.minus(least.remaining.margin).toString()).toBe("0.01");
    expect([shareText(exact("0.0001")), shareText(exact("0.004")), shareText(exact("0.996")), shareText(exact("1"))]).toEqual(["1%", "1%", "99%", "100%"]);
    expect(closedRow(exact("0.002"), { returned: exact("1"), note: "" }).title).toBe("Closed 1%");
  });
});

describe("any run of actions", () => {
  it("leaves whole cents everywhere, and every change in available is the change that was told", () => {
    for (let seed = 1n; seed <= 40n; seed += 1n) {
      const random = new SeededGenerator(seed);
      const upTo = (n: number) => Number(random.next() % BigInt(n));
      let account: DemoAccount = { available: DEMO_AVAILABLE, positions: DEMO_POSITIONS, orders: [] };
      for (let i = 0; i < 25; i += 1) {
        const position = account.positions[upTo(Math.max(1, account.positions.length))];
        const mark = exact("187.01").times(whole(97 + upTo(7))).dividedBy(100);
        const action = upTo(5);
        const at = `seed ${seed} step ${i}`;
        if (action === 0) account = openPosition(account, order("SOL-USD", String(31 + upTo(300)), 3 + upTo(5), "size"), `p${i}`);
        else if (action === 1 && position) account = addMarginTo(account, position.id, exact(`${upTo(20)}.${10 + upTo(89)}`));
        else if (action === 2 && position?.marketSymbol === "SOL-USD") {
          const done = closePosition(account, position.id, whole(1 + upTo(100)).dividedBy(100), mark, DEMO_RULES);
          if (done) {
            expect(done.account.available.minus(account.available).toString(), at).toBe(done.returned.toString());
            account = done.account;
          }
        } else if (action === 3) account = placeLimit(account, order("SOL-USD", String(100 + upTo(300)), 7, "size", "180.00"), `o${i}`);
        else account = applyMarks(account, new Map([["SOL-USD", upTo(4) === 0 ? exact("179.33") : mark]]), DEMO_RULES, () => `f${i}`).account;
        for (const amount of [account.available, ...account.positions.map((p) => p.margin), ...account.orders.map((o) => o.preview.margin)]) {
          expect(amount.decimalPlaces(), at).toBeLessThanOrEqual(2);
        }
      }
    }
  });
});
