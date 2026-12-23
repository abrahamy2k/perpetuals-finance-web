/** The screens of the demo, and how Back goes through them. */
export type Screen =
  | { readonly name: "home" }
  | { readonly name: "positions"; readonly focus?: "orders"; /** Has just opened: its row arrives last. */ readonly arriving?: string }
  | { readonly name: "position"; readonly id: string; readonly from: Screen }
  | { readonly name: "ticket"; readonly symbol: string; readonly direction: "long" | "short"; readonly from: Screen }
  | { readonly name: "markets" }
  | { readonly name: "market"; readonly symbol: string; readonly back: "home" | "markets" }
  | { readonly name: "wallet" };

export const HOME: Screen = { name: "home" };

/** The screen Back goes to: the one a screen was opened from, and Home from another tab. Nothing before Home. */
export function before(screen: Screen): Screen | undefined {
  switch (screen.name) {
    case "home":
      return undefined;
    case "position":
    case "ticket":
      return screen.from;
    case "market":
      return { name: screen.back };
    default:
      return HOME;
  }
}

/** Where that many steps back lead: Home at the furthest, and nothing from Home. */
export function stepsBack(screen: Screen, steps: number): Screen | undefined {
  let to: Screen | undefined;
  for (let step = 0; step < steps; step += 1) {
    const previous = before(to ?? screen);
    if (!previous) break;
    to = previous;
  }
  return to;
}

/** How many times Back can be pressed before it leaves the demo. */
export function depthOf(screen: Screen): number {
  const previous = before(screen);
  return previous ? 1 + depthOf(previous) : 0;
}

/** A screen as Back finds it: Positions without the row it was opened to show. */
export const plain = (screen: Screen): Screen => (screen.name === "positions" ? { name: "positions" } : screen);
