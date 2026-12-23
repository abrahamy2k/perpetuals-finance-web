"use client";

import { useMemo, useState } from "react";
import { ZERO, exact } from "@/core/decimal";
import { dollars, price } from "@/core/format";
import { leverageReadings } from "@/core/leverage";
import { savedMarkets } from "@/core/live";
import type { OrderTicket } from "@/core/ticket";
import { LeverageSheet } from "@/components/demo/LeverageSheet";

const MARGIN = exact("70");
const MARKETS = savedMarkets();
const CHOICES = MARKETS.filter((market) => market.symbol === "SOL-USD" || market.symbol === "BTC-USD").toSorted((a, b) => a.maxLeverage - b.maxLeverage);

/**
 * The leverage sheet on its own, over the ticket line it edits, so it can be tried without opening a ticket.
 * Prices, limits and rules are the venue's, as saved: SOL (max 20X) reaches Caution, BTC (max 40X) reaches Danger.
 */
export function LeverageLab({ symbol }: { readonly symbol: "SOL-USD" | "BTC-USD" }) {
  const market = MARKETS.find((m) => m.symbol === symbol);
  const [leverage, setLeverage] = useState(5);
  const [open, setOpen] = useState(true);
  const ticket = useMemo<OrderTicket | undefined>(
    () => (market ? { market: { ...market, change24h: market.change24h ?? ZERO }, direction: "long", kind: { type: "market" }, amountMode: "margin", leverage, autoClose: {} } : undefined),
    [market, leverage],
  );
  const reading = useMemo(() => (ticket && market ? leverageReadings(ticket, MARGIN, market.rules)[leverage - 1] : undefined), [ticket, market, leverage]);
  if (!market || !ticket || !reading) return null;

  return (
    <div data-glass="auto" className="min-h-dvh bg-bg-canvas">
      <main className="mx-auto flex w-full max-w-[402px] flex-col items-center gap-8 px-16 pt-[72px] text-center">
        <h1 className="type-wide-ticker text-text-primary">{market.symbol}</h1>
        <p className="type-wide-caption text-text-secondary">Long · {price(market.price)}</p>
        <p className="type-wide-balance mt-8 text-text-primary">{dollars(MARGIN).replace(".00", "")}</p>
        <p className="type-wide-caption text-text-primary">
          {reading.distance} to liquidation{reading.liquidation ? ` at ${reading.liquidation}` : ""}
        </p>
        <button type="button" onClick={() => setOpen(true)} className="demo-chip type-label-chip mt-16 h-44 rounded-full px-20 text-text-primary">
          Leverage {leverage}X
        </button>
        <nav aria-label="Market" className="mt-8 flex gap-8">
          {CHOICES.map((choice) => (
            <a key={choice.symbol} className="demo-chip type-label-chip flex h-44 items-center rounded-full px-16 text-text-primary" href={`/lab/leverage?market=${choice.baseAsset}`}>
              {choice.baseAsset}, max {choice.maxLeverage}X
            </a>
          ))}
        </nav>
      </main>
      <LeverageSheet open={open} ticket={ticket} margin={MARGIN} rules={market.rules} onDone={setLeverage} onClose={() => setOpen(false)} />
    </div>
  );
}
