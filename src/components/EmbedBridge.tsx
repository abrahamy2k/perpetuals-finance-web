"use client";

import { useEffect } from "react";
import { isAllowedParentOrigin, resizeMessage } from "@/embed/policy";

/** The parent page's origin, from `ancestorOrigins` where supported, else the referrer. */
function parentOrigin(): string | undefined {
  const ancestors = window.location.ancestorOrigins;
  if (ancestors && ancestors.length > 0) return ancestors[0];
  if (!document.referrer) return undefined;
  try {
    return new URL(document.referrer).origin;
  } catch {
    return undefined;
  }
}

/**
 * When the demo runs inside a frame on an allowed origin, it reports its height
 * so the case page can size the frame without inner scrolling. Nothing is posted
 * to any other origin.
 */
export function EmbedBridge() {
  useEffect(() => {
    if (window.parent === window) return;
    const origin = parentOrigin();
    if (!origin || !isAllowedParentOrigin(origin)) return;

    let last = 0;
    let frame = 0;
    const post = () => {
      frame = 0;
      const height = document.documentElement.scrollHeight;
      if (Math.abs(height - last) < 1) return;
      last = height;
      window.parent.postMessage(resizeMessage(height, window.location.pathname), origin);
    };
    const schedule = () => {
      if (frame === 0) frame = window.requestAnimationFrame(post);
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(document.documentElement);
    observer.observe(document.body);
    schedule();
    return () => {
      observer.disconnect();
      if (frame !== 0) window.cancelAnimationFrame(frame);
    };
  }, []);

  return null;
}
