"use client";

import { createContext, useContext } from "react";
import { Glyph } from "./Glyph";

/** Whether the person has hidden their money. One choice for Home and Wallet, kept for the visit. */
export const HiddenContext = createContext<{ readonly hidden: boolean; readonly toggle: () => void }>({ hidden: false, toggle: () => undefined });

/** An amount that hides with the balance. What stands for it has the same length whatever the amount is. */
export function Amount({ children, dots = 4 }: { readonly children: string; readonly dots?: number }) {
  const { hidden } = useContext(HiddenContext);
  if (!hidden) return children;
  return (
    <>
      <span aria-hidden="true">{"•".repeat(dots)}</span>
      <span className="sr-only">Hidden</span>
    </>
  );
}

export function HideBalance() {
  const { hidden, toggle } = useContext(HiddenContext);
  return (
    <button type="button" onClick={toggle} aria-pressed={hidden} aria-label={hidden ? "Show balance" : "Hide balance"} className="flex size-44 items-center justify-end rounded-full">
      <span className="flex size-32 items-center justify-center rounded-full bg-[rgba(120,120,128,0.16)] text-icon-primary">
        <Glyph icon="/app/icons/ui/eye.svg" size={20} />
      </span>
    </button>
  );
}
