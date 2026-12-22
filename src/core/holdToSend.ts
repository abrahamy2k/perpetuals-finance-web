/**
 * Sending an order that opens in Danger: it is held until it fills, or asked and then confirmed. Two ways, one rule:
 * nothing is sent unless the person meant it for 700 ms. Pure, so every path to `send` can be tried; mirrored by the
 * Swift app. Times are the events' own, in ms, on one clock.
 */

export const HOLD = {
  /** How long the finger stays down, and how long the question waits before it listens. */
  holdMs: 700,
  /** Let go sooner than this and it was a tap: the person wants to act and did not hold, or cannot. */
  tapMs: 300,
  /** How long the button explains itself after it was let go early. */
  hintMs: 1600,
  /** The finger may drift this far outside the button and still hold it, in px. */
  drift: 24,
} as const;

export type HoldState =
  | { readonly phase: "rest" }
  | { readonly phase: "holding"; readonly since: number }
  /** It filled. It is sent at the next turn, once a lift that was already on its way has been heard. */
  | { readonly phase: "full"; readonly since: number }
  /** Let go early: nothing was sent, and the button says how it works. */
  | { readonly phase: "short" }
  | { readonly phase: "asking"; readonly since: number };

export type HoldEvent =
  | { readonly type: "down"; readonly at: number }
  | { readonly type: "up"; readonly at: number }
  /** The finger left the button, the system took it, or the window lost the person. */
  | { readonly type: "lost" }
  | { readonly type: "filled"; readonly at: number }
  | { readonly type: "settled" }
  /**
   * A press that is not a hold: a key, assistive technology, or a tap on the question. An answer counts from when it
   * began, so one already under way before the question listens is not heard; a question counts from when it is asked.
   */
  | { readonly type: "press"; readonly began: number; readonly at: number }
  /** A press anywhere else, Escape, or the focus gone. */
  | { readonly type: "dismissed" }
  | { readonly type: "hintOver" }
  /** The order changed, or can no longer be sent. */
  | { readonly type: "changed" };

export interface HoldStep {
  readonly state: HoldState;
  readonly send: boolean;
}

export const AT_REST: HoldState = { phase: "rest" };

/** One event. What does not apply leaves the state as it is, and `send` is true on two paths only. */
export function holdStep(state: HoldState, event: HoldEvent): HoldStep {
  const to = (next: HoldState): HoldStep => ({ state: next, send: false });
  const send: HoldStep = { state: AT_REST, send: true };
  switch (event.type) {
    case "down":
      return state.phase === "rest" || state.phase === "short" ? to({ phase: "holding", since: event.at }) : to(state);
    case "up":
      if (state.phase === "holding") return to(event.at - state.since < HOLD.tapMs ? { phase: "asking", since: event.at } : { phase: "short" });
      if (state.phase === "full" && event.at - state.since < HOLD.holdMs) return to({ phase: "short" });
      return to(state);
    case "lost":
      return to(state.phase === "holding" || state.phase === "full" ? { phase: "short" } : state);
    case "filled":
      return to(state.phase === "holding" && event.at - state.since >= HOLD.holdMs ? { phase: "full", since: state.since } : state);
    case "settled":
      return state.phase === "full" ? send : to(state);
    case "press":
      if (state.phase === "rest" || state.phase === "short") return to({ phase: "asking", since: event.at });
      return state.phase === "asking" && event.began - state.since >= HOLD.holdMs ? send : to(state);
    case "dismissed":
      return to(state.phase === "asking" ? AT_REST : state);
    case "hintOver":
      return to(state.phase === "short" ? AT_REST : state);
    case "changed":
      return to(AT_REST);
  }
}
