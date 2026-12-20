/** How the simulated venue answers a confirmed order in the demo. `unknown` is found by its order ID a moment later. */
export type VenueAnswer = "filled" | "rejected" | "notSent" | "unknown";

export function isVenueAnswer(value: string | undefined): value is VenueAnswer {
  return value === "filled" || value === "rejected" || value === "notSent" || value === "unknown";
}

/** How the simulated venue answers a close or an add margin. `unknown` resolves a moment later. */
export type WriteAnswer = "done" | "rejected" | "unknown";

export function isWriteAnswer(value: string | undefined): value is WriteAnswer {
  return value === "done" || value === "rejected" || value === "unknown";
}
