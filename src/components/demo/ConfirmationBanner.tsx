"use client";

import { useEffect, useState } from "react";
import { Glyph } from "./Glyph";

/** How long a confirmation stays before it leaves (flows.md §6). */
export const BANNER_HOLD_MS = 4000;
const LEAVE_MS = 200;

export interface Confirmation {
  readonly text: string;
  /** A new key replaces the shown banner: banners never stack. */
  readonly key: number;
}

/**
 * Banner / Confirmation (flows.md §6, design-system.md §17): one neutral line with a check, under the
 * toolbar of the screen a write returns to. Announced politely, gone after 4 seconds; a tap dismisses it.
 * No colour: a confirmation is not a gain.
 */
export function ConfirmationBanner({
  confirmation,
  onDone,
  top = 104,
}: {
  readonly confirmation: Confirmation | undefined;
  readonly onDone: () => void;
  /** Distance from the top of the screen: 8 px under the toolbar of the screen it sits on. */
  readonly top?: number;
}) {
  const [leaving, setLeaving] = useState(false);
  const [shownKey, setShownKey] = useState(confirmation?.key);
  if (confirmation?.key !== shownKey) {
    setShownKey(confirmation?.key);
    setLeaving(false);
  }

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
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 z-40 flex justify-center px-16" style={{ top }}>
      {confirmation ? (
        <button
          key={confirmation.key}
          type="button"
          onClick={() => setLeaving(true)}
          data-leaving={leaving}
          aria-label={`${confirmation.text} Dismiss`}
          className="demo-banner demo-glass-card pointer-events-auto flex min-h-44 w-full max-w-[370px] items-center gap-8 rounded-full px-16 py-10 text-left text-text-primary"
        >
          <Glyph icon="/app/icons/ui/check.svg" size={16} className="shrink-0" />
          <span className="type-body-default">{confirmation.text}</span>
        </button>
      ) : null}
    </div>
  );
}
