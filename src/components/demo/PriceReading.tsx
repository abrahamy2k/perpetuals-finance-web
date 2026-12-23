"use client";

import type { Decimal } from "@/core/decimal";
import { price, signedPercent } from "@/core/format";
import { fittingSize } from "./fittingSize";
import type { ChartTouch } from "./chartTouch";
import { changeAt, chartPrice, spokenReading } from "./chartTouch";
import { useChartTouch } from "./useChartTouch";

/**
 * The big price of a market. While a point of the chart is being read it is the price at that point,
 * and the chip is the change from the start of the range; the chart's label carries the time.
 */
export function PriceReading({ touch, price: live, change: liveChange }: { readonly touch: ChartTouch; readonly price: Decimal; readonly change: Decimal | undefined }) {
  const { on, reading } = useChartTouch(touch);
  const past = on ? reading : undefined;
  const change = past ? changeAt(past) : liveChange;
  const tone = !change || change.isZero() ? "text-text-secondary" : change.isPositive() ? "text-text-gain" : "text-text-loss";
  const figure = price(past ? chartPrice(past.point.p) : live);
  const percent = change && signedPercent(change);
  return (
    <section aria-label="Price" className="@container">
      {/* The key starts the fade again each time the price comes back to now. */}
      <div key={past ? "past" : "now"} className={`flex flex-wrap items-center justify-center gap-x-12 gap-y-4 ${!past && reading ? "demo-price-back" : ""}`}>
        {/* Beside it, the gap and the chip: its own 16, and about 9.5 px a character. */}
        <p className="type-wide-balance text-text-primary" style={{ fontSize: fittingSize(figure, percent ? 28 + percent.length * 9.5 : 0) }}>
          {figure}
          {past ? <span className="sr-only">{spokenReading("", past.time)}</span> : null}
        </p>
        {percent ? <span className={`type-wide-caption rounded-full bg-surface-glass px-8 py-2 tabular-nums ${tone}`}>{percent}</span> : null}
      </div>
    </section>
  );
}
