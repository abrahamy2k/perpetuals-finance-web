"use client";

import type { PendingWrite } from "@/core/pending";
import { pendingLines } from "@/core/pending";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ZERO } from "@/core/decimal";
import { dollars, effectiveLeverage, leverage, price, signedDollars, signedPercent } from "@/core/format";
import type { HistoryEntry } from "@/core/history";
import { relativeTime } from "@/core/history";
import { coinMark } from "@/core/coinIcons";
import type { AccountSummary, PositionSnapshot } from "@/core/position";
import { heldRows, sameRows } from "@/core/positionRows";
import type { RestingOrder } from "@/core/account";
import { CoinMark } from "./CoinMark";
import type { Tab } from "./Dock";
import { revealAbove } from "./frame";
import { Dock } from "./Dock";
import { ConfirmDialog } from "./ConfirmDialog";
import type { RowNote } from "./PositionRows";
import { PositionRows } from "./PositionRows";
import { ScreenTitle, TitleBand } from "./ScreenTitle";
import type { FeedStatus } from "./StaleNote";
import { FeedNote } from "./StaleNote";
import { CLOSED_MS, reducedMotion } from "./motion";
import { usePressed, useSettle } from "./useSettle";

export interface PositionsScreenProps {
  readonly snapshots: readonly PositionSnapshot[];
  readonly account: AccountSummary;
  readonly orders: readonly RestingOrder[];
  readonly history: readonly HistoryEntry[];
  readonly now: number;
  readonly onOpenPosition: (id: string) => void;
  readonly onCancelOrder: (id: string) => void;
  /** Opens a resting order: what it would open, and where that would be liquidated. */
  readonly onOpenOrder?: ((id: string) => void) | undefined;
  readonly onTab: (tab: Tab) => void;
  readonly onNewTrade: () => void;
  /** Any open position's market is Stale: its row keeps the last reading under the banner. */
  readonly status: FeedStatus | undefined;
  /** When each open position opened, to tell apart two positions in one market and side. */
  readonly openedAt?: ReadonlyMap<string, number> | undefined;
  /** Writes still being checked: orders on top, a close or margin as a position's third line. */
  readonly pending?: readonly PendingWrite[] | undefined;
  readonly onOpenPending?: ((id: string) => void) | undefined;
  /** The position that has just opened, when its result was left by Done: every other row is in place and it comes last. */
  readonly arriving?: string | undefined;
  /** The position the person closed just now, as last read: its row leaves the list here and its result arrives in History. */
  readonly closing?: PositionSnapshot | undefined;
}

/** What the dock and its fade cover at the bottom of the screen. */
const DOCK = 136;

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
  onOpenOrder,
  onTab,
  onNewTrade,
  status,
  openedAt,
  pending = [],
  onOpenPending,
  arriving,
  closing,
}: PositionsScreenProps) {
  const pendingOrders = pending.filter((p) => p.kind === "open" || p.kind === "limit");
  const pendingOn = (positionId: string) => pending.find((p) => (p.kind === "close" || p.kind === "addMargin") && p.positionId === positionId);
  const main = useRef<HTMLElement>(null);
  // Forms and order hold still while a finger is on the list, then settle in one step.
  const pressed = usePressed(main);
  // The line under the title counts what is open from the first frame; only the row that closed takes a moment to go.
  const [scene, setScene] = useState<"seen" | "leaving" | "over">(() => (closing && !reducedMotion() ? "seen" : "over"));
  useEffect(() => {
    if (scene === "over" || pressed) return undefined;
    const timer = window.setTimeout(() => setScene(scene === "seen" ? "leaving" : "over"), scene === "seen" ? CLOSED_MS.seen : CLOSED_MS.row);
    return () => window.clearTimeout(timer);
  }, [scene, pressed]);
  const ghost = scene === "over" ? undefined : closing;
  const listed = ghost ? [...snapshots, ghost] : snapshots;
  const result = closing ? history.find((entry) => entry.positionId === closing.position.id) : undefined;
  const [rows, setRows] = useState(() => heldRows([], listed));
  const next = heldRows(rows, listed);
  if (!pressed && !sameRows(rows, next)) setRows(next);
  useSettle(main, rows.map((row) => `${row.id}:${row.state === "safe" ? "row" : "card"}`).join(" "));
  const [cancelling, setCancelling] = useState<RestingOrder | undefined>(undefined);
  // The new row is on screen when it arrives: below the fold, the screen opens scrolled to it.
  useLayoutEffect(() => {
    if (arriving) revealAbove(DOCK, document.querySelector(`[data-settle="${CSS.escape(arriving)}"]`));
  }, [arriving]);
  // Rows of one market and side carry a last line, entry and time, so each reads apart.
  const sameSide = (row: PositionSnapshot) =>
    listed.filter((other) => other.position.marketSymbol === row.position.marketSymbol && other.position.direction === row.position.direction).length > 1;
  const noteFor = (row: PositionSnapshot): RowNote | undefined => {
    const item = pendingOn(row.position.id);
    if (item) return { text: pendingLines(item).detail, checking: true };
    if (!sameSide(row)) return undefined;
    return { text: `Entry ${price(row.position.entryPrice)} · ${relativeTime(openedAt?.get(row.position.id) ?? now, now)}`, checking: false };
  };
  return (
    <div className="demo-screen relative isolate mx-auto flex min-h-dvh w-full max-w-[402px] flex-col bg-bg-canvas">
      <div aria-hidden="true" className="demo-ticket-field pointer-events-none absolute inset-x-0 top-0 -z-10 h-[360px]" />
      <TitleBand title="Positions" />
      <main ref={main} id="main" className="relative flex [overflow-anchor:none] flex-1 flex-col gap-32 px-16 pt-[68px] pb-[136px]">
        {/* The title, then what it holds, then a banner: 24 px to the first card. */}
        <div className="-mb-8 flex flex-col gap-24">
          <div className="flex flex-col gap-4">
            <ScreenTitle>Positions</ScreenTitle>
            {snapshots.length > 0 ? (
              <p className="type-wide-caption text-text-secondary">
                {snapshots.length} open · Unrealised {signedDollars(account.unrealisedPnL)}, before fees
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
          <FeedNote status={status} now={now} />
        </div>

        {pendingOrders.length > 0 ? (
          <section aria-label="Pending" data-settle="pending" className="flex flex-col gap-12">
            {pendingOrders.length > 1 ? (
              <h2 className="type-wide-section text-text-primary">Pending</h2>
            ) : null}
            <ul className="demo-quiet-group demo-quiet-rows rounded-[20px]">
              {pendingOrders.map((item) => (
                <li key={item.id}>
                  <PendingRow pending={item} onOpen={() => onOpenPending?.(item.id)} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {listed.length > 0 ? (
          <section aria-label="Open positions">
            <PositionRows rows={rows} snapshots={listed} noteFor={noteFor} arriving={arriving} closing={ghost?.position.id} gone={scene === "leaving"} onOpen={onOpenPosition} />
          </section>
        ) : null}

        {orders.length > 0 ? (
          <section id="orders" data-settle="orders" aria-labelledby="orders-title" className="flex flex-col gap-12">
            <h2 id="orders-title" className="type-wide-section text-text-primary">
              Orders
            </h2>
            <ul className="flex flex-col gap-16">
              {orders.map((order) => {
                const p = order.preview;
                const cancelPending = pending.some((w) => w.kind === "cancel" && w.orderId === order.id);
                return (
                  <li key={order.id} className="flex items-center justify-between gap-12">
                    <button
                      type="button"
                      onClick={() => onOpenOrder?.(order.id)}
                      className="flex min-h-44 min-w-0 flex-1 items-center gap-12 rounded-[12px] text-left focus-visible:outline-2 focus-visible:outline-brand-accent"
                    >
                      <CoinMark mark={coinMark(base(p.marketSymbol))} size={36} />
                      <span className="flex flex-col">
                        <span className="type-wide-label text-text-primary">
                          Limit {p.direction} · {p.marketSymbol} {leverage(p.leverage)}
                        </span>
                        <span className="type-wide-caption text-text-secondary">
                          {cancelPending ? "Checking your cancel" : `At ${price(p.entryPrice)} · Margin ${dollars(p.margin)}`}
                        </span>
                      </span>
                    </button>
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
          <h2 id="history-title" data-settle="history" className="type-wide-section text-text-primary">
            History
          </h2>
          <HistoryList entries={ghost ? history.filter((entry) => entry !== result) : history} now={now} settles arriving={result?.id} />
        </section>
      </main>
      <Dock selected="positions" onTab={onTab} onNewTrade={onNewTrade} />
      <CancelOrderDialog order={cancelling} onCancelOrder={onCancelOrder} onClose={() => setCancelling(undefined)} />
    </div>
  );
}

/** The question before a resting order is cancelled, from its row or from its own screen. */
export function CancelOrderDialog({ order, onCancelOrder, onClose }: { readonly order: RestingOrder | undefined; readonly onCancelOrder: (id: string) => void; readonly onClose: () => void }) {
  return (
    <ConfirmDialog
      open={order !== undefined}
      title="Cancel this order?"
      message={`${dollars(order?.preview.margin ?? ZERO)} margin returns to available.`}
      confirmLabel="Cancel order"
      cancelLabel="Keep"
      onConfirm={() => {
        if (order) onCancelOrder(order.id);
        onClose();
      }}
      onCancel={onClose}
    />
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

/** A pending order: two lines, text only, no glyph, no meter, no colour, on the same quiet ground as a Safe row. */
function PendingRow({ pending, onOpen }: { readonly pending: PendingWrite; readonly onOpen: () => void }) {
  const lines = pendingLines(pending);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex min-h-[72px] w-full flex-col justify-center gap-8 rounded-[20px] px-16 py-16 text-left focus-visible:outline-2 focus-visible:outline-brand-accent"
    >
      <span className="flex w-full items-baseline justify-between gap-8">
        <span className="type-wide-label whitespace-nowrap text-text-primary">{lines.title}</span>
        <span className="type-wide-label text-text-secondary">{lines.trailing}</span>
      </span>
      <span className="type-wide-label text-text-secondary">{lines.detail}</span>
    </button>
  );
}

export function HistoryList({
  entries,
  now,
  settles = false,
  arriving,
}: {
  readonly entries: readonly HistoryEntry[];
  readonly now: number;
  /** Its rows move with the list above them. */
  readonly settles?: boolean;
  /** The result of a close seen just now: it shows once the rows above have made way. */
  readonly arriving?: string | undefined;
}) {
  if (entries.length === 0) return <p className="type-wide-caption text-text-secondary">No activity yet.</p>;
  return (
    <ul className="flex flex-col gap-16">
      {entries.map((entry) => (
        <li
          key={entry.id}
          data-settle={settles ? `history ${entry.id}` : undefined}
          data-arriving={entry.id === arriving ? "" : undefined}
          className="flex items-center justify-between gap-12"
        >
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
