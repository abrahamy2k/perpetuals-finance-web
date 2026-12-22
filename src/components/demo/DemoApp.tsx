"use client";

import type { ReactNode } from "react";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { AddFundsOutcome } from "@/core/addFunds";
import type { SendOutcome } from "@/core/send";
import type { DemoAccount } from "@/core/account";
import type { LiveTransport } from "@/core/live";
import { SAVED_DAY, browserTransport, startLive } from "@/core/live";
import { DemoRoot, LiveRoot } from "./DemoRoot";
import type { FeedMode, PendingResolve, Prices, ScriptedMove } from "./feedMode";
import { scrollPosition, scrollToPosition, useFramed } from "./frame";
import { LiveFeed } from "./liveFeed";
import type { VenueAnswer, WriteAnswer } from "@/core/orderAnswer";

/** One per notice: reading the notice of the example prices says nothing about the live ones. */
const acknowledgedKey = (prices: Prices) => `perpetuals-demo-notice-${prices}`;
const listeners = new Set<() => void>();

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

function acknowledged(prices: Prices): boolean {
  try {
    return window.sessionStorage.getItem(acknowledgedKey(prices)) === "1";
  } catch {
    return false;
  }
}

/**
 * Where the app is drawn. At 1100 px and wider: a 390 column with its own scroll, a context panel 64 to its
 * right, the pair centred, and Home's field on the whole viewport; sheets open over the column. Narrower: the
 * page itself. Both are one tree, so a window resized across that width, or a tablet turned, keeps its visit:
 * the same account, the same screen and the same connection.
 */
function Shell({ framed, children }: { readonly framed: boolean; readonly children: (slot: HTMLElement | null) => ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [frame, setFrame] = useState<HTMLElement | null>(null);
  // Where the column is, for the sheets (top layer) and the field's anchor.
  useEffect(() => {
    if (!framed || !frame) return;
    const root = document.documentElement;
    const place = () => {
      const box = frame.getBoundingClientRect();
      root.style.setProperty("--frame-left", `${box.left}px`);
      root.style.setProperty("--frame-top", `${box.top}px`);
      root.style.setProperty("--frame-height", `${box.height}px`);
      const center = box.left + box.width / 2;
      // The field covers the viewport while staying centred on the column: as wide as twice the larger side.
      const width = 2 * Math.max(center, window.innerWidth - center, 720);
      root.style.setProperty("--field-width", `${width}px`);
      root.style.setProperty("--field-left", `${center - width / 2}px`);
    };
    place();
    root.dataset.framed = "";
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("resize", place);
      delete root.dataset.framed;
    };
  }, [framed, frame]);
  // Where the person was reading goes with them: the column and the page are two scroll hosts.
  const reading = useRef(0);
  const wasFramed = useRef(framed);
  useEffect(() => {
    const host: EventTarget = framed && frame ? frame : window;
    const remember = () => {
      reading.current = scrollPosition();
    };
    host.addEventListener("scroll", remember, { passive: true });
    return () => host.removeEventListener("scroll", remember);
  }, [framed, frame]);
  useLayoutEffect(() => {
    if (wasFramed.current === framed) return;
    wasFramed.current = framed;
    scrollToPosition(reading.current);
  }, [framed]);
  // Unframed, the two boxes are not there for layout: the screens sit on the page as if nothing held them.
  return (
    <div className={framed ? "demo-shell flex min-h-dvh items-center justify-center gap-64" : "contents"}>
      <div
        ref={setFrame}
        data-frame={framed ? "" : undefined}
        className={framed ? "demo-frame relative w-[390px] shrink-0 overflow-x-hidden overflow-y-auto rounded-[44px] border border-border-subtle" : "contents"}
      >
        {children(framed ? slot : null)}
      </div>
      {framed ? <aside ref={setSlot} aria-label="About this screen" className="w-[320px] shrink-0" /> : null}
    </div>
  );
}

function acknowledge(prices: Prices): void {
  try {
    window.sessionStorage.setItem(acknowledgedKey(prices), "1");
  } catch {
    // Storage can be blocked (private mode, embedded frames): the demo opens and the notice shows again next time.
  }
  for (const listener of listeners) listener();
}

type Phase =
  | { readonly name: "notice" }
  | { readonly name: "waiting" }
  | { readonly name: "failed" }
  | { readonly name: "live"; readonly feed: LiveFeed; readonly start: DemoAccount }
  /** Example prices, chosen after live ones did not answer. */
  | { readonly name: "example" };

const PRIMARY =
  "type-brand-button min-h-48 rounded-full bg-fill-primary px-24 text-text-primary shadow-[inset_0_0_0_1px_var(--color-border-glass)] transition-colors duration-150 ease-out hover:bg-fill-primary-pressed focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-accent";
const SECONDARY =
  "type-brand-button min-h-48 rounded-full px-24 text-brand-accent-soft focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-accent";

function Notice({ children }: { readonly children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[402px] flex-col justify-center gap-24 px-24">
      <h1 className="sr-only">Perpetuals Finance, web demo</h1>
      {children}
    </main>
  );
}

/** Live prices are asked for while this is on screen, and only then. */
function Waiting({ transport, onResult }: { readonly transport: LiveTransport | undefined; readonly onResult: (phase: Phase) => void }) {
  useEffect(() => {
    const feed = new LiveFeed(transport ?? browserTransport());
    return startLive(feed.data, (result) => {
      if (result.type === "failed") return onResult({ name: "failed" });
      feed.show();
      onResult({ name: "live", feed, start: result.account });
    });
  }, [transport, onResult]);
  return (
    <Notice>
      <p role="status" className="type-wide-label text-text-primary">
        Getting live prices
      </p>
    </Notice>
  );
}

/**
 * The demo shell. Before any figure is shown, and before the browser talks to anyone else, it says once per
 * visit where the prices come from and what is simulated. If live prices do not answer the person chooses:
 * try again, or example prices, and a reload to come back to live ones. A visit never moves from one to the other by itself.
 */
export function DemoApp({
  glass,
  prices = "live",
  transport,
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
  readonly prices?: Prices;
  /** The browser's own unless a test gives one. */
  readonly transport?: LiveTransport | undefined;
  readonly sendOutcome?: SendOutcome;
  readonly addFundsOutcome?: AddFundsOutcome;
  readonly orderAnswer?: VenueAnswer;
  readonly closeAnswer?: WriteAnswer;
  readonly marginAnswer?: WriteAnswer;
  readonly feed?: FeedMode;
  /** Passed by an embedding page that knows the reader's setting (README, Embedding). */
  readonly motion?: "auto" | "reduce";
  readonly contrast?: "auto" | "more";
  readonly move?: ScriptedMove | undefined;
  /** How an unknown write clears, and when (review fixtures). */
  readonly resolve?: PendingResolve;
  readonly resolveAfterMs?: number;
  /** Review fixture: the scripted move ends a position as if the app were closed (While you were away). */
  readonly whileAway?: boolean;
}) {
  const seen = useSyncExternalStore(subscribe, () => acknowledged(prices), () => false);
  const wide = useFramed();
  const [phase, setPhase] = useState<Phase>({ name: "notice" });
  const visit = { sendOutcome, addFundsOutcome, orderAnswer, closeAnswer, marginAnswer, resolve, resolveAfterMs, whileAway };
  const framed = (root: (slot: HTMLElement | null) => ReactNode) => <Shell framed={wide}>{root}</Shell>;

  function open() {
    acknowledge(prices);
    setPhase({ name: "waiting" });
  }

  let content: ReactNode;
  if (phase.name === "notice" && !seen) {
    content = (
      <Notice>
        {prices === "live" ? (
          <>
            <p className="type-wide-label text-text-primary">Prices are live. Money, orders and positions are simulated.</p>
            <p className="type-wide-caption text-text-secondary">
              Opening the demo connects your browser to Hyperliquid&apos;s public prices. It has no link with Hyperliquid. The three open
              positions are examples, placed around the current price.
            </p>
          </>
        ) : (
          <>
            <p className="type-wide-label text-text-primary">Every figure here is demo data. No real orders or funds exist.</p>
            <p className="type-wide-caption text-text-secondary">
              {prices === "saved"
                ? `Example prices from ${SAVED_DAY}, moved by a script, not the market. The three open positions are examples.`
                : "Prices follow a scripted walk, not the market. It recreates the iOS app in the browser, screen by screen."}
            </p>
          </>
        )}
        <button type="button" onClick={open} className={PRIMARY}>
          Open the demo
        </button>
      </Notice>
    );
  } else if (prices !== "live") {
    content = framed((slot) => <DemoRoot source={prices} feed={feed} move={move} contextSlot={slot} {...visit} />);
  } else if (phase.name === "live") {
    content = framed((slot) => <LiveRoot feed={phase.feed} start={phase.start} contextSlot={slot} {...visit} />);
  } else if (phase.name === "example") {
    content = framed((slot) => <DemoRoot source="saved" feed="walk" contextSlot={slot} {...visit} />);
  } else if (phase.name === "failed") {
    content = (
      <Notice>
        <div role="alert" className="flex flex-col gap-24">
          <p className="type-wide-label text-text-primary">Live prices did not answer.</p>
          <p className="type-wide-caption text-text-secondary">
            You can try again, or open the demo with example prices from {SAVED_DAY}, moved by a script. Reload the page to come
            back to live prices.
          </p>
        </div>
        <div className="flex flex-col gap-8">
          <button type="button" onClick={() => setPhase({ name: "waiting" })} className={PRIMARY}>
            Try again
          </button>
          <button type="button" onClick={() => setPhase({ name: "example" })} className={SECONDARY}>
            Open with example prices
          </button>
        </div>
      </Notice>
    );
  } else {
    content = <Waiting transport={transport} onResult={setPhase} />;
  }

  return (
    <div
      data-glass={glass}
      data-motion={motion === "reduce" ? "reduce" : undefined}
      data-contrast={contrast === "more" ? "more" : undefined}
      className="min-h-dvh bg-bg-canvas"
    >
      {content}
    </div>
  );
}
