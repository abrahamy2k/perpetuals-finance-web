import type { Decimal } from "./decimal";
import { exact } from "./decimal";
import * as TradingMath from "./math";
import type { OrderPreview } from "./ticket";

/**
 * The path of an order from the ticket to its result:
 * editing → reviewing → submitting → filled | rejected | not sent | unknown.
 * Events that do not apply to the current state leave it unchanged.
 * Mirrors `OrderFlow` in the Swift core.
 */

export type OrderOutcome =
  | { readonly type: "positionOpened"; readonly preview: OrderPreview }
  | { readonly type: "limitOrderPlaced"; readonly preview: OrderPreview }
  /** Found by the client order ID after no answer: shown with the real figures. */
  | { readonly type: "openedAfterDelay"; readonly preview: OrderPreview };

export type OrderFlowState =
  | { readonly type: "editing" }
  | { readonly type: "reviewing"; readonly preview: OrderPreview }
  /** The mark moved 0.50% or more, or the move changed the state. The new figures must be accepted first. */
  | { readonly type: "priceMoved"; readonly reviewed: OrderPreview; readonly current: OrderPreview }
  /** Sent with a limit at the slippage tolerance from the accepted price. */
  | { readonly type: "submitting"; readonly preview: OrderPreview; readonly limitPrice: Decimal }
  | { readonly type: "completed"; readonly outcome: OrderOutcome }
  /**
   * The venue confirmed it refused. "Not placed. Nothing was charged." Try again is offered, on `preview`: it follows
   * the price as a review does, so a second try never goes out on the figures of the first.
   */
  | { readonly type: "rejected"; readonly preview: OrderPreview }
  /** The request never left the device. "Order not sent. Nothing was charged." */
  | { readonly type: "notSent"; readonly preview: OrderPreview }
  /** No answer within 10 seconds. It may have opened: no Try again while positions are queried. */
  | { readonly type: "unknown"; readonly preview: OrderPreview }
  /** Still unresolved after 60 seconds of queries. "Do not place it again until this clears." */
  | { readonly type: "stillChecking"; readonly preview: OrderPreview };

export type OrderFlowEvent =
  | { readonly type: "review"; readonly preview: OrderPreview }
  /** A fresh preview computed from the latest price. */
  | { readonly type: "priceUpdated"; readonly preview: OrderPreview }
  | { readonly type: "acceptNewPrice" }
  | { readonly type: "confirm" }
  /** `preview`: the order at the price of the answer, when that is not the one it was sent at. */
  | { readonly type: "filled"; readonly preview?: OrderPreview | undefined }
  | { readonly type: "rejected" }
  | { readonly type: "notSent" }
  | { readonly type: "timedOut" }
  /** The query by client order ID found the order. */
  | { readonly type: "found" }
  /** The query confirmed the order is absent. */
  | { readonly type: "absent" }
  /** 60 seconds of queries passed without an answer. */
  | { readonly type: "lookupExpired" }
  | { readonly type: "retry" }
  | { readonly type: "edit" };

export const EDITING: OrderFlowState = { type: "editing" };

export interface OrderFlowRules {
  /** Relative move of the mark from the reviewed price that asks for new figures: 0.50%. */
  readonly priceMovedThreshold: Decimal;
  /** Limit the order carries from the accepted price: 0.5%. */
  readonly slippageTolerance: Decimal;
}

export const ORDER_FLOW_RULES: OrderFlowRules = {
  priceMovedThreshold: exact("0.005"),
  slippageTolerance: exact("0.005"),
};

/** Limit orders open at their own price, so only market orders can move. */
export function hasPriceMoved(
  reviewed: OrderPreview,
  current: OrderPreview,
  rules: OrderFlowRules = ORDER_FLOW_RULES,
): boolean {
  if (reviewed.kind.type !== "market") return false;
  const move = TradingMath.priceMove(reviewed.entryPrice, current.entryPrice);
  return move.greaterThanOrEqualTo(rules.priceMovedThreshold) || reviewed.assessment.state !== current.assessment.state;
}

const changesDanger = (a: OrderPreview, b: OrderPreview) => (a.assessment.state === "danger") !== (b.assessment.state === "danger");

/** "Nothing was charged" is said only after a confirmed rejection or a request that never left. */
export function nothingCharged(state: OrderFlowState): boolean {
  return state.type === "rejected" || state.type === "notSent";
}

export function reduceOrderFlow(
  state: OrderFlowState,
  event: OrderFlowEvent,
  rules: OrderFlowRules = ORDER_FLOW_RULES,
): OrderFlowState {
  const submit = (preview: OrderPreview): OrderFlowState => ({
    type: "submitting",
    preview,
    limitPrice: TradingMath.slippageLimit(preview.direction, preview.entryPrice, rules.slippageTolerance),
  });

  switch (state.type) {
    case "editing":
      return event.type === "review" ? { type: "reviewing", preview: event.preview } : state;

    case "reviewing":
      switch (event.type) {
        case "priceUpdated":
          return hasPriceMoved(state.preview, event.preview, rules)
            ? { type: "priceMoved", reviewed: state.preview, current: event.preview }
            : state;
        case "confirm":
          return submit(state.preview);
        case "edit":
          return EDITING;
        default:
          return state;
      }

    case "priceMoved":
      switch (event.type) {
        case "priceUpdated":
          return hasPriceMoved(state.reviewed, event.preview, rules)
            ? { type: "priceMoved", reviewed: state.reviewed, current: event.preview }
            : { type: "reviewing", preview: state.reviewed };
        case "acceptNewPrice":
          return { type: "reviewing", preview: state.current };
        case "edit":
          return EDITING;
        default:
          return state;
      }

    case "submitting":
      switch (event.type) {
        case "filled":
          return {
            type: "completed",
            outcome:
              state.preview.kind.type === "market"
                ? { type: "positionOpened", preview: event.preview ?? state.preview }
                : { type: "limitOrderPlaced", preview: state.preview },
          };
        case "rejected":
          return { type: "rejected", preview: state.preview };
        case "notSent":
          return { type: "notSent", preview: state.preview };
        case "timedOut":
          return { type: "unknown", preview: state.preview };
        default:
          return state;
      }

    case "unknown":
    case "stillChecking":
      switch (event.type) {
        case "found":
          return {
            type: "completed",
            outcome:
              state.preview.kind.type === "market"
                ? { type: "openedAfterDelay", preview: state.preview }
                : { type: "limitOrderPlaced", preview: state.preview },
          };
        case "absent":
          return { type: "rejected", preview: state.preview };
        case "lookupExpired":
          return { type: "stillChecking", preview: state.preview };
        default:
          return state;
      }

    case "rejected":
    case "notSent":
      switch (event.type) {
        case "priceUpdated":
          // Nothing is on its way: a second try is on the figures of now, and the sheet shows them first.
          return hasPriceMoved(state.preview, event.preview, rules) || changesDanger(state.preview, event.preview) ? { ...state, preview: event.preview } : state;
        case "retry":
          return submit(state.preview);
        case "edit":
          return EDITING;
        default:
          return state;
      }

    case "completed":
      return state;
  }
}
