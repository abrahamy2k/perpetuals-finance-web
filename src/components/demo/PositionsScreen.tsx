"use client";

import { dollars, leverage, liquidationPrice, price, riskPercent, signedDollars, signedPercent } from "@/core/format";
import type { HistoryEntry } from "@/core/history";
import { relativeTime } from "@/core/history";
import { coinMark } from "@/core/coinIcons";
import type { AccountSummary, PositionSnapshot } from "@/core/position";
import { sortedByRisk } from "@/core/risk";
import type { RestingOrder } from "@/core/account";
import { CoinMark } from "./CoinMark";
import type { Tab } from "./Dock";
import { Dock } from "./Dock";
import { StateWord } from "./DistanceMeter";
import { StaleNote } from "./StaleNote";


export interface PositionsScreenProps {
  readonly snapshots: readonly PositionSnapshot[];
  readonly account: AccountSummary;
  readonly orders: readonly RestingOrder[];
  readonly history: readonly HistoryEntry[];
  readonly now: number;
  readonly onOpenPosition: (id: string) => void;
  readonly onCancelOrder: (id: string) => void;
  readonly onTab: (tab: Tab) => void;
  readonly onNewTrade: () => void;
  /** Any open position's market is Stale: its row keeps the last reading under the banner. */
  readonly stale: boolean;
}

const base = (symbol: string) => symbol.replace(/-USD$/, "");

/** P1 Positions (Figma 1507:2637 and 1589:7374): open positions riskiest first, orders with Cancel, then history. */
export function PositionsScreen({ snapshots, account, orders, history, now, onOpenPosition, onCancelOrder, onTab, onNewTrade, stale }: PositionsScreenProps) {
  const rows = sortedByRisk(snapshots);
  return (
    <div className="demo-screen relative isolate mx-auto flex min-h-dvh w-full max-w-[402px] flex-col bg-bg-canvas">
      <div aria-hidden="true" className="demo-ticket-field pointer-events-none absolute inset-x-0 top-0 -z-10 h-[360px]" />
      <main id="main" className="flex flex-1 flex-col gap-32 px-16 pt-[72px] pb-[136px]">
        <h1 className="type-title-sheet text-center text-text-primary">Positions</h1>
        {stale ? <StaleNote now={now} /> : null}

        <section aria-labelledby="open-title" className="flex flex-col gap-12">
          <div className="flex flex-col gap-4">
            <h2 id="open-title" className="type-wide-section text-text-primary">
              Open positions
            </h2>
            <p className="type-wide-caption text-text-secondary">
              {rows.length === 0
                ? "No open positions."
                : `${rows.length} open · Unrealised ${signedDollars(account.unrealisedPnL)}, before fees`}
            </p>
          </div>
          <ul className="flex flex-col gap-12">
            {rows.map((row) => (
              <li key={row.position.id}>
                <PositionRow snapshot={row} onOpen={() => onOpenPosition(row.position.id)} />
              </li>
            ))}
          </ul>
        </section>

        {orders.length > 0 ? (
          <section id="orders" aria-labelledby="orders-title" className="flex scroll-mt-24 flex-col gap-12">
            <h2 id="orders-title" className="type-wide-section text-text-primary">
              Orders
            </h2>
            <ul className="flex flex-col gap-16">
              {orders.map((order) => {
                const p = order.preview;
                return (
                  <li key={order.id} className="flex items-center justify-between gap-12">
                    <span className="flex items-center gap-12">
                      <CoinMark mark={coinMark(base(p.marketSymbol))} size={36} />
                      <span className="flex flex-col">
                        <span className="type-wide-label text-text-primary">
                          Limit {p.direction} · {p.marketSymbol} {leverage(p.leverage)}
                        </span>
                        <span className="type-wide-caption text-text-secondary">
                          Opens at {price(p.entryPrice)} · Margin {dollars(p.margin)}
                        </span>
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => onCancelOrder(order.id)}
                      aria-label={`Cancel limit ${p.direction} on ${p.marketSymbol} at ${price(p.entryPrice)}`}
                      className="type-brand-link min-h-44 px-8 text-brand-accent-soft"
                    >
                      Cancel
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        <section aria-labelledby="history-title" className="flex flex-col gap-12">
          <h2 id="history-title" className="type-wide-section text-text-primary">
            History
          </h2>
          <HistoryList entries={history} now={now} />
        </section>
      </main>
      <Dock selected="positions" onTab={onTab} onNewTrade={onNewTrade} />
    </div>
  );
}

function PositionRow({ snapshot, onOpen }: { readonly snapshot: PositionSnapshot; readonly onOpen: () => void }) {
  const { position } = snapshot;
  const pnl = snapshot.unrealisedPnL;
  const tone = pnl.isZero() ? "text-text-secondary" : pnl.isPositive() ? "text-text-gain" : "text-text-loss";
  const state = snapshot.assessment.state;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="demo-glass-card flex w-full flex-col gap-8 rounded-[20px] px-16 py-16 text-left focus-visible:outline-2 focus-visible:outline-brand-accent"
    >
      <span className="flex w-full items-baseline justify-between gap-8">
        <span className="flex items-baseline gap-8">
          <span className="type-wide-label whitespace-nowrap text-text-primary">{position.marketSymbol}</span>
          <span className="type-wide-caption whitespace-nowrap text-text-secondary">
            {position.direction === "long" ? "Long" : "Short"} {leverage(position.leverage)}
          </span>
        </span>
        <span className="flex items-baseline gap-8">
          <span className={`type-wide-label whitespace-nowrap ${tone}`}>{signedDollars(pnl)}</span>
          <span className={`type-wide-caption whitespace-nowrap ${tone}`}>{signedPercent(snapshot.returnOnMargin)}</span>
        </span>
      </span>
      <span className="flex w-full items-baseline gap-6 whitespace-nowrap">
        <span className="type-wide-label text-text-primary">
          {riskPercent(snapshot.risk.distanceToLiquidation)} <span className="type-caption-default text-text-secondary">to liquidation</span>
        </span>
        <span className="type-caption-default text-text-secondary">
          Liquidation at {liquidationPrice(snapshot.liquidationPrice, position.direction)}
        </span>
        {state !== "safe" ? (
          <span className="type-caption-default ml-auto">
            <StateWord state={state} />
          </span>
        ) : null}
      </span>
    </button>
  );
}

export function HistoryList({ entries, now }: { readonly entries: readonly HistoryEntry[]; readonly now: number }) {
  if (entries.length === 0) return <p className="type-wide-caption text-text-secondary">Nothing yet.</p>;
  return (
    <ul className="flex flex-col gap-16">
      {entries.map((entry) => (
        <li key={entry.id} className="flex items-center justify-between gap-12">
          <span className="flex min-w-0 flex-1 items-center gap-12">
            {entry.asset ? (
              <CoinMark mark={coinMark(entry.asset)} size={36} />
            ) : (
              <span aria-hidden="true" className="size-36 shrink-0 rounded-full bg-surface-tint-strong-opaque" />
            )}
            <span className="flex min-w-0 flex-col">
              <span className="type-wide-label truncate text-text-primary">{entry.title}</span>
              <span className="type-wide-caption truncate text-text-secondary">
                {entry.detail} · {relativeTime(entry.at, now)}
              </span>
            </span>
          </span>
          <span className="flex shrink-0 flex-col items-end whitespace-nowrap">
            <span
              className={`type-wide-label ${entry.tone === "gain" ? "text-text-gain" : entry.tone === "loss" ? "text-text-loss" : "text-text-primary"}`}
            >
              {entry.value}
            </span>
            {entry.note ? <span className="type-wide-caption text-text-secondary">{entry.note}</span> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}
