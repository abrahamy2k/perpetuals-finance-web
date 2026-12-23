"use client";

import { useEffect, useState } from "react";
import { FieldSlice } from "./Field";
import { frameElement, useFramed } from "./frame";

const TITLE_ID = "screen-title";

/**
 * The title of a tab's own screen: Markets, Positions, Wallet. Large, on the margin, and gone with the content.
 * `quiet` keeps the heading for screen readers only, while a search takes its place.
 */
export function ScreenTitle({ children, quiet = false }: { readonly children: string; readonly quiet?: boolean }) {
  return (
    <h1 id={TITLE_ID} className={quiet ? "sr-only" : "type-title-level-one text-text-primary"}>
      {children}
    </h1>
  );
}

/**
 * The band at the top of a scrolled screen. Once the large title has gone, the same word shows here, small and
 * centred, and the content fades out under it. It is drawn, not read: the large title stays the only heading.
 * First child of the screen: sticky and zero high, so it takes no room and moves nothing.
 */
export function TitleBand({ title, quiet = false }: { readonly title: string; readonly quiet?: boolean }) {
  const [gone, setGone] = useState(false);
  // The title scrolls in the column or in the page: when that changes, it is watched against the new one.
  const framed = useFramed();

  useEffect(() => {
    const heading = document.getElementById(TITLE_ID);
    if (!heading || typeof IntersectionObserver === "undefined") return;
    const watch = new IntersectionObserver(([entry]) => entry && setGone(!entry.isIntersecting), { root: frameElement() });
    watch.observe(heading);
    return () => watch.disconnect();
  }, [framed]);

  const shown = gone && !quiet;
  return (
    <div aria-hidden="true" data-title-band={shown ? "shown" : "hidden"} className="pointer-events-none sticky top-0 z-10 h-0">
      <p
        className={`type-title-sheet relative h-72 pt-16 text-center text-text-primary transition-opacity duration-180 ease-out ${shown ? "opacity-100" : "opacity-0"}`}
      >
        <FieldSlice at="top" />
        {title}
      </p>
    </div>
  );
}
