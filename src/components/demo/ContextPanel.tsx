"use client";

import type { ContextReading, PriceSource } from "@/core/contextPanel";
import { CONTEXT_RULE, contextDemoLine } from "@/core/contextPanel";
import { useContext } from "react";
import { EntranceContext } from "./entrance";
import { DangerGlyph } from "./Sheet";

/**
 * The panel beside the column at 1100 px and wider: presentation of the web demo, not a product screen. The riskiest
 * open position with its figure at 64 in its state width, what that width means, and at the foot what is simulated.
 * A complementary landmark with no controls, and not a live region (the app announces changes).
 */
export function ContextPanel({ reading, source = "table" }: { readonly reading: ContextReading; readonly source?: PriceSource }) {
  // It comes in with Home's first block when the app arrives from the splash.
  const { entering } = useContext(EntranceContext);
  return (
    <div {...(entering ? { "data-enter": "" } : {})} className="type-wide-label flex h-full flex-col justify-center text-text-secondary">
      {reading.positionId === undefined ? (
        <p>{reading.empty}</p>
      ) : (
        <>
          <p>{reading.title}</p>
          <p className="flex flex-col">
            <span
              data-meter-state={reading.state}
              className="demo-distance-figure text-[64px] leading-[68px] text-text-primary"
              style={{ fontVariationSettings: `"wdth" ${reading.style.wdth}, "wght" ${reading.style.wght}` }}
            >
              {reading.figure}
            </span>{" "}
            <span className="pt-8">to liquidation</span>
          </p>
          {reading.label ? (
            <p className={`flex items-center gap-6 pt-8 ${reading.state === "danger" ? "text-risk-danger" : ""}`}>
              {reading.state === "danger" ? <DangerGlyph className="shrink-0" /> : null}
              <span aria-hidden="true">{reading.short}</span>
              <span className="sr-only">{reading.label}</span>
            </p>
          ) : null}
          <p className="max-w-[272px] pt-24">{CONTEXT_RULE}</p>
        </>
      )}
      <p className="type-wide-caption absolute bottom-32 max-w-[320px] text-text-muted">{contextDemoLine(source)}</p>
    </div>
  );
}
