"use client";

import type { ReactNode } from "react";
import { startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { AddFundsOutcome } from "@/core/addFunds";
import type { SendOutcome } from "@/core/send";
import type { DemoAccount } from "@/core/account";
import type { LiveTransport } from "@/core/live";
import { SAVED_DAY, browserTransport, startLive } from "@/core/live";
import { seededAccount } from "@/core/seed";
import { DemoRoot, LiveRoot } from "./DemoRoot";
import type { FeedMode, PendingResolve, Prices, ScriptedMove } from "./feedMode";
import { scrollPosition, scrollToPosition, useFramed } from "./frame";
import { LiveFeed } from "./liveFeed";
import { EntranceContext } from "./entrance";
import { PressFeedback } from "./PressFeedback";
import { HOME_ENTRANCE_MS, SPLASH_MS, reducedMotion, splashSeenMs } from "./motion";
import type { ScriptedSource } from "./useFeed";
import type { VenueAnswer, WriteAnswer } from "@/core/orderAnswer";

/**
 * Where the app is drawn. At 1100 px and wider: a 390 column with its own scroll, a context panel 64 to its
 * right, the pair centred, and Home's field on the whole viewport; sheets open over the column. Narrower: the
 * page itself. Both are one tree, so a window resized across that width, or a tablet turned, keeps its visit:
 * the same account, the same screen and the same connection.
 */
function Shell({
  framed,
  overlay,
  children,
}: {
  readonly framed: boolean;
  /** The splash: over the app, in the column when there is one. */
  readonly overlay: ReactNode;
  readonly children: (slot: HTMLElement | null) => ReactNode;
}) {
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
  // Which of the two it is, is decided by width in the CSS, so the first frame is already in its place.
  return (
    <div className="demo-shell">
      <div ref={setFrame} data-frame={framed ? "" : undefined} className="demo-frame">
        {children(framed ? slot : null)}
        {overlay}
      </div>
      {/* Its room is kept by width from the first frame; it is announced once it has something to say. */}
      <aside ref={setSlot} aria-hidden={!framed || undefined} aria-label="About this screen" className="demo-panel" />
    </div>
  );
}

/** What is under the splash once it leaves: the app on live prices, or on scripted ones. */
type Root =
  | { readonly kind: "live"; readonly feed: LiveFeed; readonly start: DemoAccount }
  | { readonly kind: "scripted"; readonly source: ScriptedSource };

type Stage =
  /** The splash holds: live prices are being asked for, or it is simply being seen. */
  | { readonly name: "splash"; readonly attempt: number }
  | { readonly name: "failed" }
  | { readonly name: "open"; readonly root: Root };

const PRIMARY =
  "type-brand-button min-h-48 rounded-full bg-fill-primary px-24 text-text-primary shadow-[inset_0_0_0_1px_var(--color-border-glass)] transition-colors duration-150 ease-out hover:bg-fill-primary-pressed focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-accent";
const SECONDARY =
  "type-brand-button min-h-48 rounded-full px-24 text-brand-accent-soft focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-accent";

/**
 * The splash: the approved image, its field first and then the mark over it. It is the first thing on screen and
 * the ground for what can happen before Home: a slow network, which gets one line under the mark, and prices
 * that do not answer, which get the choice. The words sit on the app's ink so they read on any part of the field.
 */
function Splash({
  leaving,
  slow,
  failed,
  onRetry,
  onExample,
}: {
  readonly leaving: boolean;
  readonly slow: boolean;
  readonly failed: boolean;
  readonly onRetry: () => void;
  readonly onExample: () => void;
}) {
  return (
    <div data-splash={leaving ? "leaving" : "on"} aria-hidden={leaving || undefined} className="demo-splash fixed inset-0 z-50 flex justify-center bg-bg-canvas">
      <div className="demo-splash-ground relative h-full w-full max-w-[402px] overflow-hidden">
        {/*
          The approved image in two layers of the same size, in the same box: the field, and the mark on its own
          so it can come in after it. One hand tuned file per screen density, as it is: the image optimiser
          would compress them a second time.
        */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/app/splash-field.webp"
          srcSet="/app/splash-field.webp 1x, /app/splash-field-2x.webp 2x, /app/splash-field-3x.webp 3x"
          alt=""
          width={402}
          height={874}
          fetchPriority="high"
          decoding="async"
          className="absolute inset-0 size-full object-cover"
        />
        <span aria-hidden="true" className="demo-splash-cover absolute inset-0 bg-bg-canvas" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/app/splash-logo.webp"
          srcSet="/app/splash-logo.webp 1x, /app/splash-logo-2x.webp 2x, /app/splash-logo-3x.webp 3x"
          alt=""
          width={402}
          height={874}
          fetchPriority="high"
          decoding="async"
          className="demo-splash-logo absolute inset-0 size-full object-cover"
        />
        <main className="absolute inset-0 z-10 flex flex-col px-24 pb-16">
          <h1 className="sr-only">Perpetuals Finance</h1>
          {/* Down to under the mark. On a short screen it gives way, so the choice is never cut off. */}
          <div aria-hidden="true" className="demo-splash-under-mark" />
          {failed ? (
            <div className="demo-splash-words flex shrink-0 flex-col gap-24 rounded-[24px] bg-bg-canvas/85 p-16">
              <div role="alert" className="flex flex-col gap-12">
                <p className="type-wide-label text-text-primary">Live prices did not answer.</p>
                <p className="type-wide-caption text-text-secondary">
                  You can try again, or open the demo with example prices from {SAVED_DAY}, moved by a script. Reload the page to come
                  back to live prices.
                </p>
              </div>
              <div className="flex flex-col gap-8">
                <button type="button" onClick={onRetry} className={PRIMARY}>
                  Try again
                </button>
                <button type="button" onClick={onExample} className={SECONDARY}>
                  Open with example prices
                </button>
              </div>
            </div>
          ) : (
            // Heard at once; seen only if it takes long, so a quick start shows the mark alone.
            <p role="status" data-slow={slow ? "" : undefined} className="demo-splash-line type-wide-label shrink-0 self-center rounded-full bg-bg-canvas/85 px-16 py-8 text-text-primary">
              Getting live prices
            </p>
          )}
        </main>
      </div>
    </div>
  );
}

/**
 * When the splash began, as the person saw it: the first paint of the page, which comes before this code runs.
 * Where the browser does not say, it is now.
 */
function firstPainted(): number {
  const paint = typeof performance.getEntriesByName === "function" ? performance.getEntriesByName("first-contentful-paint")[0] : undefined;
  return paint ? performance.timeOrigin + paint.startTime : Date.now();
}

const noStore = () => () => undefined;

function subscribeVisible(onChange: () => void): () => void {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}
const isVisible = () => document.visibilityState === "visible";

/**
 * The demo shell. Every visit opens on the splash and goes on to Home by itself: live prices are asked for at
 * once, and when they are in, and the mark has rested, the splash leaves while Home's blocks come in. If
 * prices do not answer the person chooses: try again, or example prices. A visit never moves from live prices
 * to example ones, or back, by itself.
 */
export function DemoApp({
  glass,
  prices = "live",
  splash: withSplash = true,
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
  /** False on a review link that names a state: it opens straight on it. Live prices always have the splash. */
  readonly splash?: boolean;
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
  const wide = useFramed();
  // Live prices always open on the splash: there is nothing to show until they answer.
  const [stage, setStage] = useState<Stage>(() =>
    withSplash || prices === "live" ? { name: "splash", attempt: 0 } : { name: "open", root: { kind: "scripted", source: prices } },
  );
  const [cover, setCover] = useState<"on" | "leaving" | "off">(stage.name === "splash" ? "on" : "off");
  const [slow, setSlow] = useState(false);
  // Home's blocks come in one after another, once, as the splash leaves.
  const [entering, setEntering] = useState(false);
  const entered = useCallback(() => setEntering(false), []);
  const entrance = useMemo(() => ({ entering, done: entered }), [entering, entered]);
  // The app keeps its own clocks, so it is drawn in the browser only: never by the server, a second too early.
  const inBrowser = useSyncExternalStore(noStore, () => true, () => false);
  const began = useRef<number | undefined>(undefined);
  const visit = { sendOutcome, addFundsOutcome, orderAnswer, closeAnswer, marginAnswer, resolve, resolveAfterMs, whileAway };

  /** The splash leaves and the app arrives under it, together. */
  function handOver(root: Root) {
    // As a transition: Home is built in small pieces under the splash, which keeps the page answering, and the
    // splash starts to leave in the same frame Home is there.
    startTransition(() => {
      setStage({ name: "open", root });
      setCover("leaving");
      setEntering(!reducedMotion());
    });
  }
  const handOverRef = useRef(handOver);
  useEffect(() => {
    handOverRef.current = handOver;
  });

  // On screen: a tab opened in the background asks nobody for anything until it is looked at.
  const visible = useSyncExternalStore(subscribeVisible, isVisible, () => false);
  const [seen, setSeen] = useState(false);
  if (visible && !seen) setSeen(true);

  const holding = stage.name === "splash" && seen;
  const attempt = stage.name === "splash" ? stage.attempt : 0;
  useEffect(() => {
    if (!holding) return;
    const since = (began.current ??= firstPainted());
    // Never before the mark is in and has rested.
    const whenSeen = (run: () => void) => window.setTimeout(run, Math.max(0, since + splashSeenMs(reducedMotion()) - Date.now()));
    if (prices !== "live") {
      const timer = whenSeen(() => handOverRef.current({ kind: "scripted", source: prices }));
      return () => window.clearTimeout(timer);
    }
    // Live prices are asked for as soon as the app is on screen, and not before.
    const feed = new LiveFeed(transport ?? browserTransport());
    let seen: number | undefined;
    let handed = false;
    const line = window.setTimeout(() => setSlow(true), SPLASH_MS.slowLine);
    const cancel = startLive(feed.data, (result) => {
      window.clearTimeout(line);
      if (result.type === "failed") return setStage({ name: "failed" });
      seen = whenSeen(() => {
        handed = true;
        // The positions are placed around the price of the moment Home appears, so its first figures are its own.
        const start = seededAccount((symbol) => feed.data.market(symbol)) ?? result.account;
        feed.show();
        handOverRef.current({ kind: "live", feed, start });
      });
    });
    return () => {
      window.clearTimeout(line);
      window.clearTimeout(seen);
      cancel();
      if (!handed) feed.stop();
    };
  }, [holding, attempt, prices, transport]);

  // The splash is gone once the cross-fade ends; then the keyboard and the screen reader start from Home's heading.
  useEffect(() => {
    if (cover !== "leaving") return;
    const timer = window.setTimeout(
      () => {
        setCover("off");
        const heading = document.querySelector<HTMLElement>("#main h1");
        if (!heading) return;
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      },
      reducedMotion() ? 0 : SPLASH_MS.handOver,
    );
    return () => window.clearTimeout(timer);
  }, [cover]);

  useEffect(() => {
    if (!entering) return;
    const timer = window.setTimeout(entered, HOME_ENTRANCE_MS.all);
    return () => window.clearTimeout(timer);
  }, [entering, entered]);

  const root = stage.name === "open" && inBrowser ? stage.root : undefined;
  return (
    <div
      data-glass={glass}
      data-motion={motion === "reduce" ? "reduce" : undefined}
      data-contrast={contrast === "more" ? "more" : undefined}
      className="min-h-dvh bg-bg-canvas"
    >
      <PressFeedback />
      <Shell
        framed={wide}
        overlay={
          cover === "off" ? null : (
            <Splash
              leaving={cover === "leaving"}
              slow={slow}
              failed={stage.name === "failed"}
              onRetry={() => {
                setSlow(false);
                setStage({ name: "splash", attempt: attempt + 1 });
              }}
              onExample={() => handOver({ kind: "scripted", source: "saved" })}
            />
          )
        }
      >
        {(slot) => (
          <EntranceContext value={entrance}>
            {root === undefined ? null : root.kind === "live" ? (
              <LiveRoot feed={root.feed} start={root.start} contextSlot={slot} {...visit} />
            ) : (
              <DemoRoot source={root.source} feed={feed} move={move} contextSlot={slot} {...visit} />
            )}
          </EntranceContext>
        )}
      </Shell>
    </div>
  );
}
