/** How the simulated venue answers a confirmed order in the demo. `unknown` is found by its order ID a moment later. */
export type VenueAnswer = "filled" | "rejected" | "notSent" | "unknown";

export function isVenueAnswer(value: string | undefined): value is VenueAnswer {
  return value === "filled" || value === "rejected" || value === "notSent" || value === "unknown";
}
