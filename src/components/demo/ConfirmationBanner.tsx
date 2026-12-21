"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Glyph } from "./Glyph";

/** How long a confirmation stays before it leaves (flows.md §6). */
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
}

/** The top of what the banner floats over: the dock's glass, or the pinned panel of a screen without the dock. */
function anchorTop(): number {
  const anchors = document.querySelectorAll<HTMLElement>("[data-banner-anchor]");
  const anchor = anchors[anchors.length - 1];
  return anchor ? anchor.getBoundingClientRect().top : window.innerHeight;
}

/** True when the list is scrolled into the space the banner added, so taking it away would move the content. */
function scrolledIntoSpace(space: number): boolean {
  const root = document.documentElement;
  return window.scrollY > 0 && window.scrollY + window.innerHeight > root.scrollHeight - space;
}

/**
 * Banner / Confirmation (flows.md §6 v2.4, design-system.md §17.3): one neutral line with a check,
 * floating 8 px above the dock (or the pinned panel), so it never covers a toolbar, a title or a heading.
 * It overlays: nothing moves when it comes or goes. While it shows, `#main` gets bottom scroll space of
 * its height plus 8, so the last row can scroll clear. Gone after 4 seconds; a tap dismisses it.
 * Its text is in the accessibility tree once, in the only live region; the drawn line is hidden from it (N11). No colour.
 */
export function ConfirmationBanner({
  confirmation,
  onDone,
}: {
  readonly confirmation: Confirmation | undefined;
  readonly onDone: () => void;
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
      setBottom(Math.max(BANNER_GAP, window.innerHeight - anchorTop() + BANNER_GAP));
      const height = banner.current?.offsetHeight ?? 44;
      document.documentElement.style.setProperty(BANNER_SPACE_PROPERTY, `${height + BANNER_GAP}px`);
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [confirmation]);

  // The scroll space is a property on <html>: never leave it behind when the banner itself goes away.
  useEffect(
    () => () => {
      document.documentElement.style.removeProperty(BANNER_SPACE_PROPERTY);
    },
    [],
  );

  // A new confirmation with the same words as the one before is still announced: the region is emptied
  // for one frame, then filled, so its text changes.
  const [announced, setAnnounced] = useState("");
  const [announcedKey, setAnnouncedKey] = useState<number | undefined>(undefined);
  if (confirmation?.key !== announcedKey) {
    setAnnouncedKey(confirmation?.key);
    setAnnounced("");
  }
  useEffect(() => {
    if (!confirmation) return;
    const fill = window.requestAnimationFrame(() => setAnnounced(confirmation.text));
    return () => window.cancelAnimationFrame(fill);
  }, [confirmation]);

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
      window.removeEventListener("scrollend", onScrollEnd);
    };
    window.addEventListener("scrollend", onScrollEnd);
    return () => window.removeEventListener("scrollend", onScrollEnd);
  }, [confirmation]);

  useEffect(() => {
    if (!confirmation) return;
    const hold = window.setTimeout(() => setLeaving(true), BANNER_HOLD_MS);
    return () => window.clearTimeout(hold);
  }, [confirmation]);

  useEffect(() => {
    if (!leaving) return;
    const done = window.setTimeout(onDone, LEAVE_MS);
    return () => window.clearTimeout(done);
  }, [leaving, onDone]);

  return (
    <div
      className="pointer-events-none fixed inset-x-0 z-40 flex justify-center px-16"
      style={{ bottom: bottom ?? 104, visibility: confirmation && bottom === undefined ? "hidden" : undefined }}
    >
      {/* The only live region for the line: announced once, at default priority. */}
      <span role="status" aria-live="polite" className="sr-only">
        {announced}
      </span>
      {confirmation ? (
        <div
          ref={banner}
          key={confirmation.key}
          data-leaving={leaving}
          className="demo-banner demo-banner-surface pointer-events-auto relative flex min-h-44 w-full max-w-[370px] items-center gap-8 rounded-full px-16 py-10 text-left text-text-primary"
        >
          <Glyph icon="/app/icons/ui/circle-check.svg" size={16} className="shrink-0" />
          <span aria-hidden="true" className="type-body-default">
            {confirmation.text}
          </span>
          {/* Tap anywhere dismisses. */}
          <button type="button" onClick={() => setLeaving(true)} aria-label="Dismiss" className="absolute inset-0 rounded-full" />
        </div>
      ) : null}
    </div>
  );
}
