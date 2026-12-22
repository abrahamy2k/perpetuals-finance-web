import type { Metadata } from "next";
import { DemoApp } from "@/components/demo/DemoApp";
import { isAddFundsOutcome } from "@/core/addFunds";
import { isSendOutcome } from "@/core/send";
import { isVenueAnswer, isWriteAnswer } from "@/core/orderAnswer";
import { isFeedMode, isPendingResolve, parseMove, parseMoveAfter, pricesFor, showsSplash } from "@/components/demo/feedMode";

export const metadata: Metadata = {
  title: "Live demo",
  description: "The Perpetuals Finance app recreated in the browser. Live prices, simulated money.",
};

export default async function DemoPage({ searchParams }: { readonly searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const glass = params.glass === "solid" ? "solid" : "auto";
  // ?prices=snapshot|table: the saved prices, or the fixed table every review parameter below uses by default.
  // A link with a review parameter opens straight on its state; &splash=1 shows the splash there too.
  const prices = pricesFor(params);
  // Review only: ?send=notSent|rejected|unknown, ?add=failed, ?order=rejected|notSent|unknown and
  // ?close= or ?margin=rejected|unknown make the first try of the visit end that way, and ?feed=stale|error
  // shows the delayed and failed feed, to check those states.
  const send = typeof params.send === "string" && isSendOutcome(params.send) ? params.send : "sent";
  const add = typeof params.add === "string" && isAddFundsOutcome(params.add) ? params.add : "added";
  const order = typeof params.order === "string" && isVenueAnswer(params.order) ? params.order : "filled";
  const close = typeof params.close === "string" && isWriteAnswer(params.close) ? params.close : "done";
  const margin = typeof params.margin === "string" && isWriteAnswer(params.margin) ? params.margin : "done";
  const feed = typeof params.feed === "string" && isFeedMode(params.feed) ? params.feed : "walk";
  const motion = params.motion === "reduce" ? "reduce" : "auto";
  const contrast = params.contrast === "more" ? "more" : "auto";
  // ?move=DOGE-USD:0.2150 moves one market 6 s after the demo opens (the Price moved check); add
  // &moveAfter=0 to open straight on the moved price (the Danger captures).
  const moveAfter = typeof params.moveAfter === "string" ? parseMoveAfter(params.moveAfter) : undefined;
  const move = typeof params.move === "string" ? parseMove(params.move, moveAfter) : undefined;
  // ?resolve=filled|rejected|notSent|stuck and ?resolveAfter=2..120 seconds: how an unknown write clears.
  const resolve = typeof params.resolve === "string" && isPendingResolve(params.resolve) ? params.resolve : "filled";
  const after = typeof params.resolveAfter === "string" && /^\d{1,3}$/.test(params.resolveAfter) ? Number(params.resolveAfter) : 12;
  const resolveAfterMs = Math.min(120, Math.max(2, after)) * 1000;
  // ?while-away: the scripted move happens as if the app had been closed (the While you were away card).
  const whileAway = "while-away" in params;
  return <DemoApp prices={prices} splash={showsSplash(params)} whileAway={whileAway} resolve={resolve} resolveAfterMs={resolveAfterMs} move={move} glass={glass} motion={motion} contrast={contrast} sendOutcome={send} addFundsOutcome={add} orderAnswer={order} closeAnswer={close} marginAnswer={margin} feed={feed} />;
}
