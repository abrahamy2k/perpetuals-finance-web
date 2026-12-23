"use client";

import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { leaveFrontSheet, sheetCount, subscribeSheets } from "./sheetStack";

const KEY = "demoDepth";
/** A sheet that closes as a screen opens is one change, not two. */
const SETTLE_MS = 50;
/** Longer than a sheet takes to leave: what is still open by then has refused to. */
const REFUSED_MS = 350;

function entryDepth(): number {
  const state = window.history.state as Readonly<Record<string, unknown>> | null;
  const depth = state?.[KEY];
  return typeof depth === "number" ? depth : 0;
}

/**
 * The browser's Back, and the back gesture of a phone. Each screen on the way from Home and each open sheet holds one
 * entry, so Back closes the sheet in front, then goes to the screen before by `onBack`, and from Home it leaves. In
 * another page's frame it adds nothing: that history is not this app's.
 */
export function useBrowserBack(screens: number, onBack: () => void): void {
  const sheets = useSyncExternalStore(subscribeSheets, sheetCount, () => 0);
  const wanted = screens + sheets;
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
    const settle = () => {
      if (returning) return;
      const at = entryDepth();
      const to = latest.current.wanted;
      for (let depth = at + 1; depth <= to; depth += 1) window.history.pushState({ ...window.history.state, [KEY]: depth }, "");
      if (to < at) {
        returning = true;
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
        schedule.current(0);
        return;
      }
      for (let steps = latest.current.wanted - entryDepth(); steps > 0; steps -= 1) {
        if (sheetCount() > 0) leaveFrontSheet();
        else latest.current.onBack();
      }
      // A sheet that waits for an answer has stayed, and forward goes nowhere: the entries are put right.
      schedule.current(REFUSED_MS);
    };
    window.addEventListener("popstate", popped);
    schedule.current(SETTLE_MS);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("popstate", popped);
      window.history.scrollRestoration = scrollRestoration;
      schedule.current = () => undefined;
    };
  }, []);

  useEffect(() => schedule.current(SETTLE_MS), [wanted]);
}
