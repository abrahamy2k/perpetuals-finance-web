import type { ContextReading } from "@/core/contextPanel";
import { CONTEXT_RULE, contextDemoLine } from "@/core/contextPanel";
import { DangerGlyph } from "./Sheet";

/**
 * The 1440 context panel (flows.md §5 P, v2.6): presentation of the web demo, not a product screen. It reads
 * the core: the screen, the riskiest open position at its state width with its full label, the rule and the
 * demo line. A complementary landmark with no controls, and not a live region (the app announces changes).
 */
export function ContextPanel({ screen, reading }: { readonly screen: string; readonly reading: ContextReading }) {
  return (
    <div className="flex flex-col gap-24">
      <h2 className="type-wide-section text-text-primary">{screen}</h2>
      {reading.positionId === undefined ? (
        <p className="type-wide-label text-text-secondary">{reading.empty}</p>
      ) : (
        <div className="flex flex-col gap-8">
          <p className="type-wide-label text-text-secondary">{reading.title}</p>
          <p className="flex items-baseline gap-12">
            <span
              data-meter-state={reading.state}
              className="demo-distance-figure text-[40px] leading-[48px] text-text-primary"
              style={{ fontVariationSettings: `"wdth" ${reading.style.wdth}, "wght" ${reading.style.wght}` }}
            >
              {reading.figure}
            </span>
            <span className="type-body-default text-text-secondary">to liquidation</span>
          </p>
          {reading.label ? (
            <p className={`type-body-strong flex items-center gap-6 ${reading.state === "danger" ? "text-risk-danger" : "text-text-secondary"}`}>
              {reading.state === "danger" ? <DangerGlyph className="shrink-0" /> : null}
              {reading.label}
            </p>
          ) : null}
        </div>
      )}
      <p className="type-wide-label max-w-[320px] text-text-secondary">{CONTEXT_RULE}</p>
      <p className="type-wide-label max-w-[320px] text-text-secondary">{contextDemoLine(false)}</p>
    </div>
  );
}
