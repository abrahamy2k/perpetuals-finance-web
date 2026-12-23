"use client";

import type { PointerEvent } from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Confirmation } from "./ConfirmationBanner";
import { NOTICE_GLYPH } from "./ConfirmationBanner";
import { frameElement } from "./frame";
import { Glyph } from "./Glyph";

/** From the top of the screen, and past the row a liquidation may cover. */
const GAP = 8;
/** Over a title: its line box has the rest of the space in it. Two lines fit over the title of an ending. */
const CLEAR = 4;
const LEAVE_MS = 160;
/** A finger that moves this far has swiped it away. */
const SWIPE = 16;

/** The row of the sheet's title, its X included, or the title of a full screen. */
function titleRow(front: HTMLElement): Element | null {
  return front.querySelector("header") ?? document.getElementById(front.getAttribute("aria-labelledby") ?? "");
}

/**
 * What happened without the person asking, while a sheet or a result is open: over it, at the top of the screen, inside
 * the dialog, since everything outside one is inert. It takes nothing from what is under it: a tap or a swipe only lets
 * it go. It waits until it covers neither the title nor a button. A liquidation does not wait: with no room it stands on
 * the title row until it is dismissed, never on the figure, the amount or the buttons at the foot.
 */
export function NoticeOver({ notice, front, quiet, onDone, sayOnce }: {
  readonly notice: Confirmation;
  /** The dialog in front. */
  readonly front: HTMLDialogElement;
  /** Something is being sent, or a position is being drawn as it opens: what has not shown yet waits. */
  readonly quiet: boolean;
  readonly onDone: (key: number) => void;
  /** Whether this is the first time it is announced, here or at the foot of the screen. */
  readonly sayOnce: (key: number) => boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState<number | undefined>(undefined);
  const [shown, setShown] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const from = useRef<number | undefined>(undefined);
  const urgent = notice.tone === "liquidated";
  const visible = top !== undefined && (shown || !quiet);
  if (visible && !shown) setShown(true);

  useLayoutEffect(() => {
    const place = () => {
      const row = titleRow(front)?.getBoundingClientRect();
      const height = box.current?.offsetHeight ?? 0;
      const edge = frameElement()?.getBoundingClientRect().top ?? 0;
      if (!row || row.top - edge >= GAP + height + CLEAR) setTop(edge + GAP);
      else setTop(urgent ? Math.max(edge + GAP, row.bottom + GAP - height) : undefined);
    };
    place();
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(place);
    observer?.observe(front);
    for (const child of front.querySelectorAll(".demo-sheet, .demo-outcome")) observer?.observe(child);
    // The sheet rises as it opens: where its title rests is known when it lands.
    front.addEventListener("animationend", place);
    front.addEventListener("scroll", place);
    window.addEventListener("resize", place);
    return () => {
      observer?.disconnect();
      front.removeEventListener("animationend", place);
      front.removeEventListener("scroll", place);
      window.removeEventListener("resize", place);
    };
  }, [front, urgent]);

  // Announced once it shows: the region is there first, and then it is filled.
  const [said, setSaid] = useState({ text: "", aloud: false });
  const { key, text } = notice;
  useEffect(() => {
    if (!visible) return undefined;
    const frame = window.requestAnimationFrame(() => setSaid({ text, aloud: sayOnce(key) }));
    return () => window.cancelAnimationFrame(frame);
  }, [visible, key, text, sayOnce]);

  useEffect(() => {
    if (!leaving) return undefined;
    const timer = window.setTimeout(() => onDone(key), LEAVE_MS);
    return () => {
      window.clearTimeout(timer);
      // Its sheet has closed under it while it left: it is still gone.
      onDone(key);
    };
  }, [leaving, key, onDone]);

  const lifted = (event: PointerEvent) => {
    if (from.current !== undefined && Math.abs(event.clientY - from.current) > SWIPE) setLeaving(true);
    from.current = undefined;
  };

  return createPortal(
    <div data-notice-over={visible ? "" : undefined} className="demo-notice-over pointer-events-none fixed z-50 flex justify-center px-16" style={{ top: top ?? 0, visibility: visible ? undefined : "hidden" }}>
      <span role="status" aria-live={said.text !== "" && !said.aloud ? "off" : urgent ? "assertive" : "polite"} className="sr-only">
        {said.text}
      </span>
      <div
        ref={box}
        data-leaving={leaving}
        className={`${visible ? "demo-banner" : ""} demo-banner-surface pointer-events-auto relative flex min-h-44 w-full max-w-[370px] items-center gap-8 rounded-[22px] px-16 py-10 text-left text-text-primary`}
      >
        <Glyph icon={NOTICE_GLYPH[notice.tone ?? "confirmation"]} size={16} className={`shrink-0 ${urgent ? "text-risk-danger" : ""}`} />
        <span aria-hidden="true" className="type-wide-caption">
          {notice.text}
        </span>
        <button
          type="button"
          onClick={() => setLeaving(true)}
          onPointerDown={(event) => {
            from.current = event.clientY;
            event.currentTarget.setPointerCapture?.(event.pointerId);
          }}
          onPointerUp={lifted}
          onPointerCancel={lifted}
          aria-label="Dismiss"
          className="absolute inset-0 touch-none rounded-[22px]"
        />
      </div>
    </div>,
    front,
  );
}
