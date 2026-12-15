"use client";

import { useEffect } from "react";
import { allowedParent, postToParent } from "@/embed/channel";

/**
 * When the demo runs inside a frame on an allowed origin, it reports its height
 * (`pf:height`) so the case page can size the frame. Nothing is posted to any
 * other origin.
 */
export function EmbedBridge() {
  useEffect(() => {
    if (!allowedParent()) return;

    let last = 0;
    let frame = 0;
    const post = () => {
      frame = 0;
      const height = document.documentElement.scrollHeight;
      if (Math.abs(height - last) < 1) return;
      last = height;
      postToParent({ type: "pf:height", height: Math.ceil(height), path: window.location.pathname });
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
