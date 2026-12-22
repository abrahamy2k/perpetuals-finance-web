"use client";

import type { PendingWrite } from "@/core/pending";
import { pendingLines } from "@/core/pending";
import type { ReactNode } from "react";
import { useState } from "react";
import { rowStateLabel } from "@/core/copy";
import { ZERO } from "@/core/decimal";
import { dollars, effectiveLeverage, leverage, liquidationPrice, price, riskPercent, signedDollars, signedPercent } from "@/core/format";
import type { HistoryEntry } from "@/core/history";
import { relativeTime } from "@/core/history";
import { coinMark } from "@/core/coinIcons";
import type { AccountSummary, PositionSnapshot } from "@/core/position";
import { sortedByRisk } from "@/core/risk";
import type { RestingOrder } from "@/core/account";
import { CoinMark } from "./CoinMark";
import type { Tab } from "./Dock";
import { Dock } from "./Dock";
import { ConfirmDialog } from "./ConfirmDialog";
import { DangerGlyph } from "./Sheet";
import { ScreenTitle, TitleBand } from "./ScreenTitle";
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
  /** When each open position opened, to tell apart two positions in one market and side. */
  readonly openedAt?: ReadonlyMap<string, number> | undefined;
  /** Writes still being checked: orders on top, a close or margin as a position's third line. */
  readonly pending?: readonly PendingWrite[] | undefined;
  readonly onOpenPending?: ((id: string) => void) | undefined;
  /** First line under the title: the example prices note. */
  readonly note?: ReactNode;
}

const base = (symbol: string) => symbol.replace(/-USD$/, "");

/** Positions: open positions riskiest first, orders with Cancel, then history. */
export function PositionsScreen({
  snapshots,
  account,
  orders,
  history,
  now,
  onOpenPosition,
  onCancelOrder,
  onTab,
  onNewTrade,
  stale,
  openedAt,
  pending = [],
  onOpenPending,
  note,
}: PositionsScreenProps) {
  const pendingOrders = pending.filter((p) => p.kind === "open" || p.kind === "limit");
  const pendingOn = (positionId: string) => pending.find((p) => (p.kind === "close" || p.kind === "addMargin") && p.positionId === positionId);
  const rows = sortedByRisk(snapshots);
  const [cancelling, setCancelling] = useState<RestingOrder | undefined>(undefined);
  // Rows of one market and side carry a third line, entry and time, so each reads apart.
  const sameSide = (row: PositionSnapshot) =>
    rows.filter((other) => other.position.marketSymbol === row.position.marketSymbol && other.position.direction === row.position.direction).length > 1;
  return (
    <div className="demo-screen relative isolate mx-auto flex min-h-dvh w-full max-w-[402px] flex-col bg-bg-canvas">
      <div aria-hidden="true" className="demo-ticket-field pointer-events-none absolute inset-x-0 top-0 -z-10 h-[360px]" />
      <TitleBand title="Positions" />
      <main id="main" className="flex flex-1 flex-col gap-32 px-16 pt-[68px] pb-[136px]">
        {/* The title, then what it holds, then a banner: 24 px to the first card. */}
        <div className="-mb-8 flex flex-col gap-24">
          <div className="flex flex-col gap-4">
            <ScreenTitle>Positions</ScreenTitle>
            {rows.length > 0 ? (
              <p className="type-wide-caption text-text-secondary">
                {rows.length} open · Unrealised {signedDollars(account.unrealisedPnL)}, before fees
              </p>
            ) : (
              <>
                <p className="type-wide-caption text-text-secondary">No open positions. Pick a market to open one.</p>
                <button type="button" onClick={() => onTab("markets")} className="type-brand-link min-h-44 self-start text-brand-accent-soft">
                  Browse markets
                </button>
              </>
            )}
          </div>
          {note}
          {stale ? <StaleNote now={now} /> : null}
        </div>

        {pendingOrders.length > 0 ? (
          <section aria-label="Pending" className="flex flex-col gap-12">
            {pendingOrders.length > 1 ? (
              <h2 className="type-wide-section text-text-primary">Pending</h2>
            ) : null}
            <ul className="flex flex-col gap-12">
              {pendingOrders.map((item) => (
                <li key={item.id}>
                  <PendingRow pending={item} onOpen={() => onOpenPending?.(item.id)} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {rows.length > 0 ? (
          <section aria-label="Open positions">
            <ul className="flex flex-col gap-12">
              {rows.map((row) => (
                <li key={row.position.id}>
                  <PositionRow
                    snapshot={row}
                    onOpen={() => onOpenPosition(row.position.id)}
                    opened={sameSide(row) ? relativeTime(openedAt?.get(row.position.id) ?? now, now) : undefined}
                    checking={(() => {
                      const item = pendingOn(row.position.id);
                      return item ? pendingLines(item).detail : undefined;
                    })()}
                  />
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {orders.length > 0 ? (
          <section id="orders" aria-labelledby="orders-title" className="flex flex-col gap-12">
            <h2 id="orders-title" className="type-wide-section text-text-primary">
              Orders
            </h2>
            <ul className="flex flex-col gap-16">
              {orders.map((order) => {
                const p = order.preview;
                const cancelPending = pending.some((w) => w.kind === "cancel" && w.orderId === order.id);
                return (
                  <li key={order.id} className="flex items-center justify-between gap-12">
                    <span className="flex items-center gap-12">
                      <CoinMark mark={coinMark(base(p.marketSymbol))} size={36} />
                      <span className="flex flex-col">
                        <span className="type-wide-label text-text-primary">
                          Limit {p.direction} · {p.marketSymbol} {leverage(p.leverage)}
                        </span>
                        <span className="type-wide-caption text-text-secondary">
                          {cancelPending ? "Checking your cancel" : `Opens at ${price(p.entryPrice)} · Margin ${dollars(p.margin)}`}
                        </span>
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setCancelling(order)}
                      disabled={cancelPending}
                      aria-label={`Cancel limit ${p.direction} on ${p.marketSymbol} at ${price(p.entryPrice)}`}
                      className="type-brand-link min-h-44 px-8 text-brand-accent-soft disabled:text-text-muted"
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
      <ConfirmDialog
        open={cancelling !== undefined}
        title="Cancel this order?"
        message={`${dollars(cancelling?.preview.margin ?? ZERO)} margin returns to available.`}
        confirmLabel="Cancel order"
        cancelLabel="Keep"
        onConfirm={() => {
          if (cancelling) onCancelOrder(cancelling.id);
          setCancelling(undefined);
        }}
        onCancel={() => setCancelling(undefined)}
      />
    </div>
  );
}

/**
 * The first line of a position: market, side and leverage on the left, result and return on the right. The demo's
 * own rows fit on one line from 390 px up. When a row does not fit (a narrower card, a longer result), both sides
 * give up the same share of the width, so both break together: the side goes under the market and the return
 * under the result. No figure is cut, and the right edge holds.
 */
export function PositionHeadline({ snapshot }: { readonly snapshot: PositionSnapshot }) {
  const { position, unrealisedPnL: pnl } = snapshot;
  const tone = pnl.isZero() ? "text-text-secondary" : pnl.isPositive() ? "text-text-gain" : "text-text-loss";
  return (
    <span data-headline className="flex w-full items-baseline justify-between gap-4 whitespace-nowrap">
      <span className="flex flex-wrap items-baseline gap-x-8 gap-y-4">
        <span className="type-wide-label text-text-primary">{position.marketSymbol}</span>
        <span className="type-wide-change text-text-secondary">
          {position.direction === "long" ? "Long" : "Short"} {effectiveLeverage(snapshot.effectiveLeverage)}
        </span>
      </span>
      <span className="flex flex-wrap items-baseline justify-end gap-x-8 gap-y-4">
        <span className={`type-wide-label ${tone}`}>{signedDollars(pnl)}</span>
        <span className={`type-wide-change ${tone}`}>{signedPercent(snapshot.returnOnMargin)}</span>
      </span>
    </span>
  );
}

function PositionRow({
  snapshot,
  onOpen,
  opened,
  checking,
}: {
  readonly snapshot: PositionSnapshot;
  readonly onOpen: () => void;
  readonly opened?: string | undefined;
  /** "Checking your 50% close": a pending close or margin on this position, in the third line's slot. */
  readonly checking?: string | undefined;
}) {
  const { position } = snapshot;
  const state = snapshot.assessment.state;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="demo-glass-card flex w-full flex-col gap-8 rounded-[20px] px-16 py-16 text-left focus-visible:outline-2 focus-visible:outline-brand-accent"
    >
      <PositionHeadline snapshot={snapshot} />
      {/* One phrase and the short state label, 8 px apart with no dot (the dot sits inside the label), read as one. */}
      <span className="flex w-full flex-wrap items-baseline gap-x-8 gap-y-4 whitespace-nowrap">
        <span className="type-wide-label text-text-primary">
          {riskPercent(snapshot.risk.distanceToLiquidation)}{" "}
          <span className="type-caption-default text-text-secondary">
            to liquidation at {liquidationPrice(snapshot.liquidationPrice, position.direction)}
          </span>
        </span>
        {state === "danger" ? (
          <span className="type-caption-default flex items-center gap-4 text-risk-danger">
            <span className="sr-only">· </span>
            <DangerGlyph className="shrink-0" />
            {/* The word, not the triangle, sits on the row's baseline. */}
            <span className="self-baseline">Danger</span>
          </span>
        ) : state === "caution" ? (
          <span className="type-caption-default text-text-secondary">
            <span className="sr-only">· </span>
            {rowStateLabel(snapshot.assessment)}
          </span>
        ) : null}
      </span>
      {checking ? (
        <span className="type-wide-label text-text-secondary">{checking}</span>
      ) : opened ? (
        <span className="type-wide-change text-text-secondary">
          Entry {price(position.entryPrice)} · {opened}
        </span>
      ) : null}
    </button>
  );
}

/** Row / Pending: two lines, text only, no glyph, no meter, no colour. */
function PendingRow({ pending, onOpen }: { readonly pending: PendingWrite; readonly onOpen: () => void }) {
  const lines = pendingLines(pending);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="demo-glass-card flex min-h-[72px] w-full flex-col justify-center gap-8 rounded-[20px] px-16 py-16 text-left focus-visible:outline-2 focus-visible:outline-brand-accent"
    >
      <span className="flex w-full items-baseline justify-between gap-8">
        <span className="type-wide-label whitespace-nowrap text-text-primary">{lines.title}</span>
        <span className="type-wide-label text-text-secondary">{lines.trailing}</span>
      </span>
      <span className="type-wide-label text-text-secondary">{lines.detail}</span>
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
            <CoinMark mark={coinMark(entry.asset ?? "USDC")} size={36} />
            <span className="flex min-w-0 flex-col">
              <span className="type-wide-label break-words text-text-primary">{entry.title}</span>
              {/* One detail line: the market part truncates first, the time hugs and is never cut. */}
              <span className="type-wide-caption flex min-w-0 text-text-secondary">
                <span className="truncate">{entry.detail}</span>
                <span className="shrink-0 whitespace-pre">{` · ${relativeTime(entry.at, now)}`}</span>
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
