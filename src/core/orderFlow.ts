import type { Decimal } from "./decimal";
import { exact } from "./decimal";
import type { OrderPreview } from "./ticket";

export type OrderOutcome =
  | { readonly type: "positionOpened"; readonly preview: OrderPreview }
  | { readonly type: "limitOrderPlaced"; readonly preview: OrderPreview };

export type OrderFlowState =
  | { readonly type: "editing" }
  | { readonly type: "reviewing"; readonly preview: OrderPreview }
  /** The price moved while the user was reviewing. The new figures must be accepted first. */
  | { readonly type: "priceMoved"; readonly reviewed: OrderPreview; readonly current: OrderPreview }
  | { readonly type: "submitting"; readonly preview: OrderPreview }
  | { readonly type: "completed"; readonly outcome: OrderOutcome }
  /** Nothing was charged. The order can be sent again or edited. */
  | { readonly type: "failed"; readonly preview: OrderPreview };

export type OrderFlowEvent =
  | { readonly type: "review"; readonly preview: OrderPreview }
  /** A fresh preview computed from the latest price. */
  | { readonly type: "priceUpdated"; readonly preview: OrderPreview }
  | { readonly type: "acceptNewPrice" }
  | { readonly type: "confirm" }
  | { readonly type: "submissionSucceeded" }
  | { readonly type: "submissionFailed" }
  | { readonly type: "retry" }
  | { readonly type: "edit" };

export const EDITING: OrderFlowState = { type: "editing" };

/** Relative move of the entry price the review sheet tolerates before it asks for new figures. */
export const DEFAULT_PRICE_TOLERANCE = exact("0.001");

/**
 * The path of an order from the ticket to its result. Events that do not apply
 * to the current state leave it unchanged. Mirrors `OrderFlow` in the Swift core.
 */
export function reduceOrderFlow(
  state: OrderFlowState,
  event: OrderFlowEvent,
  priceTolerance: Decimal = DEFAULT_PRICE_TOLERANCE,
): OrderFlowState {
  const hasMoved = (reviewed: OrderPreview, current: OrderPreview): boolean => {
    if (reviewed.kind.type !== "market" || reviewed.entryPrice.lessThanOrEqualTo(0)) return false;
    return current.entryPrice.minus(reviewed.entryPrice).abs().dividedBy(reviewed.entryPrice).greaterThan(priceTolerance);
  };

  switch (state.type) {
    case "editing":
      return event.type === "review" ? { type: "reviewing", preview: event.preview } : state;

    case "reviewing":
      switch (event.type) {
        case "priceUpdated":
          return hasMoved(state.preview, event.preview)
            ? { type: "priceMoved", reviewed: state.preview, current: event.preview }
            : state;
        case "confirm":
          return { type: "submitting", preview: state.preview };
        case "edit":
          return EDITING;
        default:
          return state;
      }

    case "priceMoved":
      switch (event.type) {
        case "priceUpdated":
          return hasMoved(state.reviewed, event.preview)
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
      if (event.type === "submissionSucceeded") {
        const outcome: OrderOutcome =
          state.preview.kind.type === "market"
            ? { type: "positionOpened", preview: state.preview }
            : { type: "limitOrderPlaced", preview: state.preview };
        return { type: "completed", outcome };
      }
      return event.type === "submissionFailed" ? { type: "failed", preview: state.preview } : state;

    case "failed":
      if (event.type === "retry") return { type: "submitting", preview: state.preview };
      return event.type === "edit" ? EDITING : state;

    case "completed":
      return state;
  }
}
