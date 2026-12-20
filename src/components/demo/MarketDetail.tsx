"use client";

import type { Decimal } from "@/core/decimal";
import { compactDollars, dollars, fundingPercent, leverage, liquidationPrice, price, riskPercent, signedDollars, signedPercent } from "@/core/format";
import type { HistoryEntry } from "@/core/history";
import type { LiveMarket } from "@/core/live";
import type { PositionSnapshot } from "@/core/position";
import type { Direction } from "@/core/types";
import { CoinMark } from "./CoinMark";
import { StateWord } from "./DistanceMeter";
import { Glyph } from "./Glyph";
import { HistoryList } from "./PositionsScreen";
import { PriceChart } from "./PriceChart";
import type { PricePoint } from "./priceHistory";
import { StaleNote } from "./StaleNote";

export interface MarketDetailProps {
  readonly market: LiveMarket;
  readonly high24h: Decimal | undefined;
  readonly positions: readonly PositionSnapshot[];
  readonly available: Decimal;
  readonly activity: readonly HistoryEntry[];
  readonly now: number;
  readonly onBack: () => void;
  readonly onOpenPosition: (id: string) => void;
  readonly onTrade: (direction: Direction) => void;
  readonly points: readonly PricePoint[];
  readonly stale: boolean;
  readonly lastUpdate: number | undefined;
}

/** M2 Market detail (Figma 1487:2091 and 1487:2244): price and change, your position, info, Long and Short. */
export function MarketDetail({
  market,
  high24h,
  positions,
  available,
  activity,
  now,
  onBack,
  onOpenPosition,
  onTrade,
  points,
  stale,
  lastUpdate,
}: MarketDetailProps) {
  const change = market.change24h;
  const tone = !change || change.isZero() ? "text-text-secondary" : change.isPositive() ? "text-text-gain" : "text-text-loss";
  const { stats } = market;
  const info: Array<[string, string]> = [];
  if (stats.volume24h) info.push(["24h volume", compactDollars(stats.volume24h)]);
  if (high24h) info.push(["24h high", price(high24h.greaterThan(market.price) ? high24h : market.price)]);
  if (stats.openInterest) info.push(["Open interest", compactDollars(stats.openInterest)]);
  if (stats.fundingRatePerHour) info.push(["Funding", `${fundingPercent(stats.fundingRatePerHour)} per hour`]);
  info.push(["Max leverage", leverage(market.maxLeverage)]);

  return (
    <div className="demo-screen relative isolate mx-auto flex min-h-dvh w-full max-w-[402px] flex-col bg-bg-canvas">
      <div aria-hidden="true" className="demo-ticket-field pointer-events-none absolute inset-x-0 top-0 -z-10 h-[420px]" />
      <header className="grid h-[72px] shrink-0 grid-cols-[44px_1fr_44px] items-center gap-8 px-16 pt-[28px]">
        <button type="button" onClick={onBack} aria-label="Back" className="demo-glass flex size-44 items-center justify-center rounded-full text-icon-primary">
          <Glyph icon="/app/icons/ui/chevron-left.svg" size={22} />
        </button>
        <div className="flex items-center justify-center gap-8">
          <span className="flex flex-col items-center">
            <h1 className="type-wide-ticker text-text-primary">{market.baseAsset}</h1>
            <span className="type-wide-caption text-text-secondary">{market.name}</span>
          </span>
          <CoinMark mark={market.mark} size={24} />
        </div>
      </header>
      <main id="main" className="flex flex-1 flex-col gap-24 px-16 pt-16 pb-24">
        {stale ? <StaleNote lastUpdate={lastUpdate} now={now} /> : null}
        <section aria-label="Price" className="flex items-center justify-center gap-12">
          <p className="type-wide-balance text-text-primary">{price(market.price)}</p>
          {change ? <span className={`type-wide-caption rounded-full bg-surface-glass px-8 py-2 ${tone}`}>{signedPercent(change)}</span> : null}
        </section>
        <PriceChart points={points} now={now} label={`${market.symbol} price`} stale={stale} />

        {positions.length > 0 ? (
          <section aria-labelledby="your-position" className="flex flex-col gap-12">
            <h2 id="your-position" className="type-wide-section text-text-primary">
              Your position
            </h2>
            {positions.map((snapshot) => {
              const pnl = snapshot.unrealisedPnL;
              const pnlTone = pnl.isZero() ? "text-text-secondary" : pnl.isPositive() ? "text-text-gain" : "text-text-loss";
              const state = snapshot.assessment.state;
              return (
                <button
                  key={snapshot.position.id}
                  type="button"
                  onClick={() => onOpenPosition(snapshot.position.id)}
                  className="demo-glass-card flex w-full flex-col gap-8 rounded-[20px] px-16 py-16 text-left focus-visible:outline-2 focus-visible:outline-brand-accent"
                >
                  <span className="flex w-full items-baseline justify-between gap-8">
                    <span className="flex items-baseline gap-8">
                      <span className="type-wide-label whitespace-nowrap text-text-primary">{market.symbol}</span>
                      <span className="type-wide-caption whitespace-nowrap text-text-secondary">
                        {snapshot.position.direction === "long" ? "Long" : "Short"} {leverage(snapshot.position.leverage)}
                      </span>
                    </span>
                    <span className="flex items-baseline gap-8">
                      <span className={`type-wide-label whitespace-nowrap ${pnlTone}`}>{signedDollars(pnl)}</span>
                      <span className={`type-wide-caption whitespace-nowrap ${pnlTone}`}>{signedPercent(snapshot.returnOnMargin)}</span>
                    </span>
                  </span>
                  <span className="flex w-full flex-wrap items-baseline gap-x-12 gap-y-4">
                    <span className="type-wide-label text-text-primary">
                      {riskPercent(snapshot.risk.distanceToLiquidation)} <span className="type-wide-caption text-text-secondary">to liquidation</span>
                    </span>
                    <span className="type-wide-caption text-text-secondary">
                      Liquidation at {liquidationPrice(snapshot.liquidationPrice, snapshot.position.direction)}
                    </span>
                    {state !== "safe" ? <StateWord state={state} /> : null}
                  </span>
                </button>
              );
            })}
          </section>
        ) : null}

        <p className="type-wide-caption text-center text-text-secondary">
          Available to trade: <span className="text-brand-accent-soft">{dollars(available)}</span>
        </p>

        <section aria-labelledby="info-title" className="flex flex-col gap-12 border-t border-border-subtle pt-16">
          <h2 id="info-title" className="type-wide-section text-text-primary">
            Info
          </h2>
          <dl className="flex flex-col gap-12">
            {info.map(([term, detail]) => (
              <div key={term} className="flex items-center justify-between gap-16">
                <dt className="type-wide-label text-text-secondary">{term}</dt>
                <dd className="type-wide-label text-right text-text-primary">{detail}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="market-activity" className="flex flex-col gap-12 border-t border-border-subtle pt-16">
          <h2 id="market-activity" className="type-wide-section text-text-primary">
            Recent activity
          </h2>
          {activity.length > 0 ? (
            <HistoryList entries={activity} now={now} />
          ) : (
            <p className="type-wide-caption text-text-secondary">No {market.symbol} activity yet.</p>
          )}
        </section>
      </main>
      <footer className="demo-input-panel sticky bottom-0 flex flex-col gap-12 px-16 pt-16 pb-32">
        {stale ? <p className="type-wide-caption text-center text-text-secondary">Prices delayed. Trading resumes when prices update.</p> : null}
        <div className="flex gap-12">
        <button type="button" disabled={stale} onClick={() => onTrade("long")} className="type-brand-button h-[50px] flex-1 rounded-full bg-fill-primary text-text-primary hover:bg-fill-primary-pressed disabled:bg-surface-glass disabled:text-text-muted">
          Long
        </button>
        <button type="button" disabled={stale} onClick={() => onTrade("short")} className="type-brand-button h-[50px] flex-1 rounded-full bg-fill-primary text-text-primary hover:bg-fill-primary-pressed disabled:bg-surface-glass disabled:text-text-muted">
          Short
        </button>
        </div>
      </footer>
    </div>
  );
}
