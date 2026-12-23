"use client";

import { useEffect, useRef } from "react";
import { frontSheet, subscribeSheets } from "./sheetStack";

/** The title of the sheet in front, or of the screen. */
function shownTitle(): HTMLElement | null {
  const front = frontSheet();
  if (!front) return document.querySelector<HTMLElement>(".demo-screen h1");
  return document.getElementById(front.getAttribute("aria-labelledby") ?? "");
}

function focusTitle(): void {
  const title = shownTitle();
  if (!title) return;
  title.tabIndex = -1;
  title.focus({ preventScroll: true });
}

/**
 * After every change of screen the focus is on the new title, so a keyboard or a screen reader starts from its top.
 * While a sheet is open or leaving, what is behind it cannot take the focus: it does as soon as the sheet has closed.
 * When what had the focus goes and nothing takes it, the title in front does too: a button that a full close, a
 * liquidation or a dismissed notice took away would leave it on the page, and the next Tab would start over.
 */
export function useScreenFocus(screen: unknown): void {
  const shown = useRef(screen);
  const due = useRef(false);
  useEffect(() => {
    const move = () => {
      if (!due.current || document.querySelector("dialog[open]")) return;
      due.current = false;
      focusTitle();
    };
    if (shown.current !== screen) {
      shown.current = screen;
      due.current = true;
      move();
    }
    return subscribeSheets(move);
  }, [screen]);

  const last = useRef<Element | null>(null);
  useEffect(() => {
    const note = (event: FocusEvent) => {
      if (event.target instanceof Element) last.current = event.target;
    };
    document.addEventListener("focusin", note);
    return () => document.removeEventListener("focusin", note);
  }, []);
  const recover = useRef(() => {
    const gone = last.current && (!last.current.isConnected || last.current.closest("dialog:not([open])"));
    if (!gone || document.activeElement !== document.body) return;
    last.current = null;
    focusTitle();
  });
  // After every drawing and every sheet, since any of them can take it away.
  useEffect(() => recover.current());
  useEffect(() => subscribeSheets(recover.current), []);
}
