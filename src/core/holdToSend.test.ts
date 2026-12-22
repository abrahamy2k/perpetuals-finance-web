import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { Decimal } from "./decimal";
import type { HoldEvent, HoldState } from "./holdToSend";
import { AT_REST, HOLD, holdStep } from "./holdToSend";
import { SeededGenerator } from "./seededGenerator";

const run = (...events: HoldEvent[]) => {
  let state: HoldState = AT_REST;
  let sent = 0;
  for (const event of events) {
    const next = holdStep(state, event);
    state = next.state;
    if (next.send) sent += 1;
  }
  return { phase: state.phase, sent };
};
const press = (at: number, began = at): HoldEvent => ({ type: "press", began, at });

describe("hold to send", () => {
  it("sends what was held for 700 ms, once", () => {
    expect(run({ type: "down", at: 0 }, { type: "filled", at: 700 })).toEqual({ phase: "full", sent: 0 });
    expect(run({ type: "down", at: 0 }, { type: "filled", at: 700 }, { type: "settled" }, { type: "settled" }, { type: "up", at: 900 })).toEqual({ phase: "rest", sent: 1 });
  });

  it("does not fill early", () => {
    expect(run({ type: "down", at: 0 }, { type: "filled", at: 699 }, { type: "settled" })).toEqual({ phase: "holding", sent: 0 });
  });

  it("sends nothing when it was let go early, even if the lift is heard after it filled", () => {
    expect(run({ type: "down", at: 0 }, { type: "up", at: 650 }, { type: "filled", at: 700 }, { type: "settled" })).toEqual({ phase: "short", sent: 0 });
    expect(run({ type: "down", at: 0 }, { type: "filled", at: 760 }, { type: "up", at: 650 }, { type: "settled" })).toEqual({ phase: "short", sent: 0 });
    expect(run({ type: "down", at: 0 }, { type: "filled", at: 760 }, { type: "up", at: 720 }, { type: "settled" }).sent).toBe(1);
  });

  it("asks after a tap, and tells it from an abandoned hold at 300 ms", () => {
    expect(run({ type: "down", at: 0 }, { type: "up", at: 299 }).phase).toBe("asking");
    expect(run({ type: "down", at: 0 }, { type: "up", at: 300 }).phase).toBe("short");
  });

  it("hears the answer only when it began 700 ms after the question", () => {
    expect(run(press(0), press(699))).toEqual({ phase: "asking", sent: 0 });
    expect(run(press(0), press(720, 650))).toEqual({ phase: "asking", sent: 0 });
    expect(run(press(0), press(700))).toEqual({ phase: "rest", sent: 1 });
    // The question counts from when it was asked, not from an old press that never ended.
    expect(run(press(5000, 0), press(5010)).sent).toBe(0);
  });

  it("is ended by a change of the order, a lost finger or a press elsewhere, in every phase", () => {
    const ways: HoldEvent[][] = [[{ type: "down", at: 0 }], [{ type: "down", at: 0 }, { type: "filled", at: 700 }], [press(0)]];
    for (const way of ways) {
      const after = run(...way, { type: "changed" }, { type: "filled", at: 2000 }, { type: "settled" });
      expect(after).toEqual({ phase: "rest", sent: 0 });
    }
    expect(run({ type: "down", at: 0 }, { type: "filled", at: 700 }, { type: "lost" }, { type: "settled" }).sent).toBe(0);
    expect(run(press(0), { type: "dismissed" }, press(900))).toEqual({ phase: "asking", sent: 0 });
  });

  it("never sends without 700 ms of intent, in 20,000 random visits", () => {
    const random = new SeededGenerator(29n);
    const below = (limit: number) => new Decimal(random.next().toString()).mod(limit).toNumber();
    let sends = 0;
    for (let visit = 0; visit < 20_000; visit += 1) {
      let state: HoldState = AT_REST;
      let now = 0;
      // Kept apart from the machine: when the finger landed and when the question came, if nothing has ended them.
      let down: number | undefined;
      let asked: number | undefined;
      for (let i = 0; i < 12; i += 1) {
        now += below(450);
        const events: HoldEvent[] = [
          { type: "down", at: now },
          { type: "up", at: now - below(60) },
          { type: "lost" },
          { type: "filled", at: now },
          { type: "settled" },
          { type: "press", began: now - below(120), at: now },
          { type: "press", began: now, at: now },
          { type: "dismissed" },
          { type: "hintOver" },
          { type: "changed" },
        ];
        const event = events[below(events.length)] as HoldEvent;
        const next = holdStep(state, event);
        if (next.send) {
          sends += 1;
          const held = down !== undefined && now - down >= HOLD.holdMs && event.type === "settled";
          const answered = asked !== undefined && event.type === "press" && event.began - asked >= HOLD.holdMs;
          expect(held || answered).toBe(true);
        }
        if (event.type === "down" && down === undefined && asked === undefined) down = now;
        if (event.type === "lost" || event.type === "changed" || next.send) down = undefined;
        if (event.type === "up" && down !== undefined && event.at - down < HOLD.holdMs) down = undefined;
        if (next.state.phase !== "asking") asked = undefined;
        else if (state.phase !== "asking") asked = event.type === "up" ? event.at : now;
        state = next.state;
      }
    }
    expect(sends).toBeGreaterThan(100);
  });

  it("fills in the CSS for as long as it is held", () => {
    const css = readFileSync(fileURLToPath(new URL("../app/globals.css", import.meta.url)), "utf8");
    expect(css).toContain(`transition: transform ${HOLD.holdMs}ms linear`);
    expect(css).toContain(`animation: demo-hold-asking ${HOLD.holdMs}ms linear`);
  });
});
