"use client";

import type { ReactNode } from "react";
import { useLayoutEffect, useRef } from "react";

/**
 * A block whose height follows its content over the 240 ms step instead of jumping. In a sheet that hangs from
 * the bottom edge, what sits under the block never moves: the block and everything above it rise. Content that
 * arrives is drawn at once and revealed; an interrupted change continues from where it is.
 */
export function Unfold({ children }: { readonly children?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);

  const fit = () => {
    if (box.current && content.current) box.current.style.height = `${content.current.offsetHeight}px`;
  };

  // Every render that may have changed the content, in the frame that draws it.
  useLayoutEffect(fit);

  // Changes with no render: a narrower screen wraps a line.
  useLayoutEffect(() => {
    if (!content.current || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(fit);
    observer.observe(content.current);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={box} className="demo-unfold">
      <div ref={content} className="flow-root">
        {children}
      </div>
    </div>
  );
}
