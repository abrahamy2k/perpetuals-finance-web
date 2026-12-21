"use client";

import { useSyncExternalStore } from "react";
import type { AddFundsOutcome } from "@/core/addFunds";
import type { SendOutcome } from "@/core/send";
import { meterAxes } from "@/core/meterStyle";
import { DemoRoot } from "./DemoRoot";
import type { FeedMode, PendingResolve, ScriptedMove } from "./feedMode";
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
  resolve = "filled",
  resolveAfterMs = 12_000,
  whileAway = false,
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
  /** How an unknown write clears, and when (review fixtures, flows.md §6 step 8). */
  readonly resolve?: PendingResolve;
  readonly resolveAfterMs?: number;
  /** Review fixture: the scripted move ends a position as if the app were closed (While you were away). */
  readonly whileAway?: boolean;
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
        <DemoRoot
          sendOutcome={sendOutcome}
          addFundsOutcome={addFundsOutcome}
          orderAnswer={orderAnswer}
          closeAnswer={closeAnswer}
          marginAnswer={marginAnswer}
          feed={feed}
          move={move}
          resolve={resolve}
          resolveAfterMs={resolveAfterMs}
          whileAway={whileAway}
        />
      ) : (
        <main className="mx-auto flex min-h-dvh w-full max-w-[402px] flex-col justify-center gap-24 px-24">
          <h1 className="sr-only">Perpetuals Finance, web demo</h1>
          {/* Demo data first, before any figure; then the product's phrase as its specimen (design-system.md §18.7). */}
          <p className="type-wide-label text-text-primary">Every figure here is demo data. No real orders or funds exist.</p>
          <p className="flex items-baseline gap-8" aria-hidden="true">
            <span className="demo-distance-figure text-[20px] leading-[24px] text-text-primary" style={{ fontVariationSettings: meterAxes("safe") }}>
              19.5%
            </span>
            <span className="type-body-default text-text-secondary">to liquidation</span>
          </p>
          <p className="type-wide-caption text-text-secondary">
            Prices follow a scripted walk, not the market. It recreates the iOS app in the browser, screen by screen.
          </p>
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
