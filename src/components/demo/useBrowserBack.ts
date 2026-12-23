"use client";

import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { isSending, leaveFrontSheet, sheetCount, subscribeSheets } from "./sheetStack";

const KEY = "demoDepth";
/** A sheet that closes as a screen opens is one change, not two. */
const SETTLE_MS = 50;
/** Longer than a sheet takes to leave: what is still open by then has refused to. */
const REFUSED_MS = 350;
/**
 * Entries kept in hand while something is being sent, for the Backs that have to wait. They are added right after the
 * tap that sends: a browser's own Back skips the entries that a page adds with no tap before them, so one that is put
 * back after a Back would not stop the next.
 */
const SPARE = 2;
/** Longer than a browser takes to go back. */
const RETURN_MS = 1000;

function entryDepth(): number {
  const state = window.history.state as Readonly<Record<string, unknown>> | null;
  const depth = state?.[KEY];
  return typeof depth === "number" ? depth : 0;
}

/**
 * The browser's Back, and the back gesture of a phone. Each screen on the way from Home and each open sheet holds one
 * entry, so Back closes the sheet in front, then goes to the screen before by `onBack`, and from Home it leaves. While
 * something is being sent Back waits: it takes a spare entry, and nothing is put back until the answer. In
 * another page's frame it adds nothing: that history is not this app's.
 */
export function useBrowserBack(screens: number, onBack: (steps: number) => void): void {
  const sheets = useSyncExternalStore(subscribeSheets, sheetCount, () => 0);
  const sending = useSyncExternalStore(subscribeSheets, isSending, () => false);
  const wanted = screens + sheets + (sending ? SPARE : 0);
  const latest = useRef({ wanted, onBack });
  useLayoutEffect(() => {
    latest.current = { wanted, onBack };
  });
  const schedule = useRef<(ms: number) => void>(() => undefined);

  useEffect(() => {
    if (window.self !== window.top) return undefined;
    const { scrollRestoration } = window.history;
    // Each screen puts its own scroll back.
    window.history.scrollRestoration = "manual";
    let timer: number | undefined;
    /** Going back over entries that are no longer needed: the event that follows is this code's, not the person's. */
    let returning = false;
    let returned: number | undefined;
    /** The spare entries are there: from now to the answer nothing is added. */
    let reserved = false;
    const settle = () => {
      if (returning || (reserved && isSending())) return;
      reserved = isSending();
      const at = entryDepth();
      const to = latest.current.wanted;
      // What Next.js keeps in the entry stays in it: without that its own listener would load the page again.
      for (let depth = at + 1; depth <= to; depth += 1) window.history.pushState({ ...window.history.state, [KEY]: depth }, "");
      if (to < at) {
        returning = true;
        returned = window.setTimeout(() => {
          returning = false;
        }, RETURN_MS);
        window.history.go(to - at);
      }
    };
    schedule.current = (ms) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(settle, ms);
    };
    const popped = () => {
      if (returning) {
        returning = false;
        window.clearTimeout(returned);
        schedule.current(0);
        return;
      }
      if (isSending()) return;
      // Sheets first, one step each, and what is left through the screens, at once.
      const steps = latest.current.wanted - entryDepth();
      const closing = Math.min(steps, sheetCount());
      for (let step = 0; step < closing; step += 1) leaveFrontSheet();
      if (steps > closing) latest.current.onBack(steps - closing);
      // Forward goes nowhere: the entries are put right.
      schedule.current(REFUSED_MS);
    };
    window.addEventListener("popstate", popped);
    schedule.current(SETTLE_MS);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(returned);
      window.removeEventListener("popstate", popped);
      window.history.scrollRestoration = scrollRestoration;
      schedule.current = () => undefined;
    };
  }, []);

  useEffect(() => schedule.current(SETTLE_MS), [wanted]);
}
