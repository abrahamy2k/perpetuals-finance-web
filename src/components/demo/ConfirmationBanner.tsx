"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { frameElement, hostBottom, scrollMetrics } from "./frame";
import { Glyph } from "./Glyph";

/** How long a confirmation stays before it leaves. */
export const BANNER_HOLD_MS = 4000;
const LEAVE_MS = 160;
/** Gap between the banner and the dock, or the pinned panel on a screen without the dock. */
export const BANNER_GAP = 8;
/** The scroll space the banner adds while it shows, read by `#main` (globals.css). */
export const BANNER_SPACE_PROPERTY = "--demo-banner-space";

export interface Confirmation {
  readonly text: string;
  /** A new key replaces the shown banner: banners never stack. */
  readonly key: number;
  /**
   * Confirmation (circle check, 4 s), outcome of a pending write that did not go through (info circle, 6 s),
   * or an event nobody asked for just now, held until it is tapped: circle check, info circle for an order that was
   * cancelled, the Danger triangle for a liquidation.
   */
  readonly tone?: "confirmation" | "outcome" | "event" | "cancelled" | "liquidated" | undefined;
  /** An event banner opens what it reports (the position's summary). */
  readonly onOpen?: (() => void) | undefined;
}

/** How long each kind holds: events stay until tapped or dismissed. */
export function holdFor(tone: Confirmation["tone"]): number | undefined {
  if (tone === "event" || tone === "cancelled" || tone === "liquidated") return undefined;
  return tone === "outcome" ? 6000 : BANNER_HOLD_MS;
}

export const NOTICE_GLYPH: Record<NonNullable<Confirmation["tone"]>, string> = {
  confirmation: "/app/icons/ui/circle-check.svg",
  event: "/app/icons/ui/circle-check.svg",
  outcome: "/app/icons/ui/info-circle.svg",
  cancelled: "/app/icons/ui/info-circle.svg",
  liquidated: "/app/icons/ui/alert-triangle.svg",
};

/** The top of what the banner floats over: the dock's glass, or the pinned panel of a screen without the dock. */
function anchorTop(): number {
  const anchors = document.querySelectorAll<HTMLElement>("[data-banner-anchor]");
  const anchor = anchors[anchors.length - 1];
  return anchor ? anchor.getBoundingClientRect().top : hostBottom();
}

const always = () => true;

/** True when the list is scrolled into the space the banner added, so taking it away would move the content. */
function scrolledIntoSpace(space: number): boolean {
  const { top, view, height } = scrollMetrics();
  return top > 0 && top + view > height - space;
}

/**
 * Banner / Confirmation: one neutral line with a check,
 * floating 8 px above the dock (or the pinned panel), so it never covers a toolbar, a title or a heading.
 * It overlays: nothing moves when it comes or goes. While it shows, `#main` gets bottom scroll space of
 * its height plus 8, so the last row can scroll clear. Gone after 4 seconds; a tap dismisses it.
 * Its text is in the accessibility tree once, in the only live region; the drawn line is hidden from it. No colour.
 */
export function ConfirmationBanner({
  confirmation,
  screen,
  onDone,
  sayOnce = always,
}: {
  readonly confirmation: Confirmation | undefined;
  /** The screen it shows on: one that waits goes on to the next, and each has its own foot. */
  readonly screen?: unknown;
  /** The banner has left; `key` says which, since another may have taken its place. */
  readonly onDone: (key: number) => void;
  /** Whether this is the first time it is announced, here or over a sheet. */
  readonly sayOnce?: (key: number) => boolean;
}) {
  const [leaving, setLeaving] = useState(false);
  const [shownKey, setShownKey] = useState(confirmation?.key);
  const [bottom, setBottom] = useState<number | undefined>(undefined);
  const banner = useRef<HTMLDivElement>(null);
  if (confirmation?.key !== shownKey) {
    setShownKey(confirmation?.key);
    setLeaving(false);
  }

  // Place it over the anchor of the screen it confirms on, and give the list its scroll space.
  useLayoutEffect(() => {
    if (!confirmation) return;
    const place = () => {
      setBottom(Math.max(BANNER_GAP, hostBottom() - anchorTop() + BANNER_GAP));
      const height = banner.current?.offsetHeight ?? 44;
      document.documentElement.style.setProperty(BANNER_SPACE_PROPERTY, `${height + BANNER_GAP}px`);
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [confirmation, screen]);

  // The scroll space is a property on <html>: never leave it behind when the banner itself goes away.
  useEffect(
    () => () => {
      document.documentElement.style.removeProperty(BANNER_SPACE_PROPERTY);
    },
    [],
  );

  // A new confirmation with the same words as the one before is still announced: the region is emptied
  // for one frame, then filled, so its text changes.
  const [said, setSaid] = useState({ text: "", aloud: false });
  const [announcedKey, setAnnouncedKey] = useState<number | undefined>(undefined);
  if (confirmation?.key !== announcedKey) {
    setAnnouncedKey(confirmation?.key);
    setSaid({ text: "", aloud: false });
  }
  useEffect(() => {
    if (!confirmation) return;
    const fill = window.requestAnimationFrame(() => setSaid({ text: confirmation.text, aloud: sayOnce(confirmation.key) }));
    return () => window.cancelAnimationFrame(fill);
  }, [confirmation, sayOnce]);

  // When it leaves, the space goes at once, unless the list is scrolled into it: then at the end of a scroll.
  useEffect(() => {
    if (confirmation) return;
    const root = document.documentElement;
    const space = Number.parseFloat(root.style.getPropertyValue(BANNER_SPACE_PROPERTY)) || 0;
    if (space === 0) return;
    const clear = () => root.style.removeProperty(BANNER_SPACE_PROPERTY);
    if (!scrolledIntoSpace(space)) {
      clear();
      return;
    }
    const onScrollEnd = () => {
      if (scrolledIntoSpace(space)) return;
      clear();
    };
    const target: EventTarget = frameElement() ?? window;
    target.addEventListener("scrollend", onScrollEnd);
    return () => target.removeEventListener("scrollend", onScrollEnd);
  }, [confirmation]);

  useEffect(() => {
    if (!confirmation) return;
    const ms = holdFor(confirmation.tone);
    if (ms === undefined) return;
    const hold = window.setTimeout(() => setLeaving(true), ms);
    return () => window.clearTimeout(hold);
  }, [confirmation]);

  useEffect(() => {
    if (!leaving || shownKey === undefined) return;
    const done = window.setTimeout(() => onDone(shownKey), LEAVE_MS);
    return () => {
      window.clearTimeout(done);
      // A sheet has opened over it while it left: it is still gone.
      onDone(shownKey);
    };
  }, [leaving, onDone, shownKey]);

  return (
    <div
      className="pointer-events-none fixed inset-x-0 z-40 flex justify-center px-16"
      style={{ bottom: bottom ?? 104, visibility: confirmation && bottom === undefined ? "hidden" : undefined }}
    >
      {/* The only live region for the line: announced once, at default priority. */}
      <span role="status" aria-live={said.text !== "" && !said.aloud ? "off" : confirmation?.tone === "liquidated" ? "assertive" : "polite"} className="sr-only">
        {said.text}
      </span>
      {confirmation ? (
        <div
          ref={banner}
          key={confirmation.key}
          data-leaving={leaving}
          className="demo-banner demo-banner-surface pointer-events-auto relative flex min-h-44 w-full max-w-[370px] items-center gap-8 rounded-[22px] px-16 py-10 text-left text-text-primary"
        >
          <Glyph
            icon={NOTICE_GLYPH[confirmation.tone ?? "confirmation"]}
            size={16}
            className={`shrink-0 ${confirmation.tone === "liquidated" ? "text-risk-danger" : ""}`}
          />
          <span aria-hidden="true" className="type-body-default">
            {confirmation.text}
          </span>
          {confirmation.onOpen ? (
            <>
              {/* An event opens what it reports; the small button only lets it go. */}
              <button
                type="button"
                onClick={() => {
                  confirmation.onOpen?.();
                  setLeaving(true);
                }}
                aria-label="View position"
                className="absolute inset-0 rounded-full"
              />
              <button
                type="button"
                onClick={() => setLeaving(true)}
                aria-label="Dismiss"
                className="relative ml-auto flex size-32 shrink-0 items-center justify-center rounded-full text-text-secondary"
              >
                <Glyph icon="/app/icons/ui/x.svg" size={14} />
              </button>
            </>
          ) : (
            // Tap anywhere dismisses.
            <button type="button" onClick={() => setLeaving(true)} aria-label="Dismiss" className="absolute inset-0 rounded-full" />
          )}
        </div>
      ) : null}
    </div>
  );
}
