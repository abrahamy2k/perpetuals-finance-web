"use client";

import { useSyncExternalStore } from "react";
import type { AddFundsOutcome } from "@/core/addFunds";
import type { SendOutcome } from "@/core/send";
import { DemoRoot } from "./DemoRoot";
import type { FeedMode, ScriptedMove } from "./feedMode";
import type { VenueAnswer, WriteAnswer } from "@/core/orderAnswer";

const ACKNOWLEDGED = "perpetuals-demo-notice";
const listeners = new Set<() => void>();

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

function acknowledged(): boolean {
  try {
    return window.sessionStorage.getItem(ACKNOWLEDGED) === "1";
  } catch {
    return false;
  }
}

function acknowledge(): void {
  try {
    window.sessionStorage.setItem(ACKNOWLEDGED, "1");
  } catch {
    // Storage can be blocked (private mode, embedded frames): the notice simply shows again next time.
  }
  for (const listener of listeners) listener();
}

/**
 * The demo shell. Before any figure is shown it says, once per visit, that the demo runs on demo data
 * with simulated funds (gate 3). The product screens themselves carry no demo labels.
 */
export function DemoApp({
  glass,
  sendOutcome = "sent",
  addFundsOutcome = "added",
  orderAnswer = "filled",
  closeAnswer = "done",
  marginAnswer = "done",
  feed = "walk",
  motion = "auto",
  contrast = "auto",
  move,
}: {
  readonly glass: "auto" | "solid";
  readonly sendOutcome?: SendOutcome;
  readonly addFundsOutcome?: AddFundsOutcome;
  readonly orderAnswer?: VenueAnswer;
  readonly closeAnswer?: WriteAnswer;
  readonly marginAnswer?: WriteAnswer;
  readonly feed?: FeedMode;
  /** Passed by an embedding page that knows the reader's setting (webflow-plan §C). */
  readonly motion?: "auto" | "reduce";
  readonly contrast?: "auto" | "more";
  readonly move?: ScriptedMove | undefined;
}) {
  const seen = useSyncExternalStore(subscribe, acknowledged, () => false);
  return (
    <div
      data-glass={glass}
      data-motion={motion === "reduce" ? "reduce" : undefined}
      data-contrast={contrast === "more" ? "more" : undefined}
      className="min-h-dvh bg-bg-canvas"
    >
      {seen ? (
        <DemoRoot sendOutcome={sendOutcome} addFundsOutcome={addFundsOutcome} orderAnswer={orderAnswer} closeAnswer={closeAnswer} marginAnswer={marginAnswer} feed={feed} move={move} />
      ) : (
        <main className="mx-auto flex min-h-dvh w-full max-w-[402px] flex-col justify-center gap-24 px-24">
          <h1 className="type-brand-button text-text-primary">Perpetuals Finance, web demo</h1>
          <div className="flex flex-col gap-12">
            <p className="type-body-default text-text-secondary">
              This demo runs on demo data with simulated funds. Prices follow a scripted walk, not the market, and no
              real order is ever sent.
            </p>
            <p className="type-body-default text-text-secondary">It recreates the iOS app in the browser, screen by screen.</p>
          </div>
          <button
            type="button"
            onClick={acknowledge}
            className="type-brand-button min-h-48 rounded-full bg-fill-primary px-24 text-text-primary shadow-[inset_0_0_0_1px_var(--color-border-glass)] transition-colors duration-150 ease-out hover:bg-fill-primary-pressed focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-accent"
          >
            Open the demo
          </button>
        </main>
      )}
    </div>
  );
}
