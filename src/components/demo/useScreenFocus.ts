"use client";

import { useEffect, useRef } from "react";
import { subscribeSheets } from "./sheetStack";

/**
 * After every change of screen the focus is on the new title, so a keyboard or a screen reader starts from its top.
 * While a sheet is open or leaving, what is behind it cannot take the focus: it does as soon as the sheet has closed.
 */
export function useScreenFocus(screen: unknown): void {
  const shown = useRef(screen);
  const due = useRef(false);
  useEffect(() => {
    const move = () => {
      if (!due.current || document.querySelector("dialog[open]")) return;
      due.current = false;
      const title = document.querySelector<HTMLElement>(".demo-screen h1");
      if (!title) return;
      title.tabIndex = -1;
      title.focus({ preventScroll: true });
    };
    if (shown.current !== screen) {
      shown.current = screen;
      due.current = true;
      move();
    }
    return subscribeSheets(move);
  }, [screen]);
}
