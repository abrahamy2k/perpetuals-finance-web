"use client";

import type { PendingWrite } from "@/core/pending";
import { pendingLines } from "@/core/pending";
import { shortAddress } from "@/core/send";
import { coinMark } from "@/core/coinIcons";
import { dollars, signedDollars } from "@/core/format";
import type { HistoryEntry } from "@/core/history";
import { relativeTime } from "@/core/history";
import type { AccountSummary } from "@/core/position";
import { EntryRow } from "./EntryRow";
import type { Tab } from "./Dock";
import { Dock } from "./Dock";
import { ScreenTitle, TitleBand } from "./ScreenTitle";
import { fittingSize } from "./fittingSize";
import { Glyph } from "./Glyph";
import { Amount, HideBalance } from "./HiddenAmounts";
import type { FeedStatus } from "./StaleNote";
import { FeedNote } from "./StaleNote";

export interface WalletScreenProps {
  readonly account: AccountSummary;
  readonly history: readonly HistoryEntry[];
  /** Equity and unrealised PnL are of the last prices: the banner says when those are delayed. */
  readonly status?: FeedStatus | undefined;
  /** For the relative time on every activity row. */
  readonly now?: number | undefined;
  readonly onAddFunds: () => void;
  readonly onSend: () => void;
  readonly onTab: (tab: Tab) => void;
  readonly onNewTrade: () => void;
  /** Sends and credits still being checked: on top of the activity. */
  readonly pending?: readonly PendingWrite[] | undefined;
}

/** Wallet: available, Add funds and Send, the balance, USDC activity. */
export function WalletScreen({ account, history, status, now, onAddFunds, onSend, onTab, onNewTrade, pending = [] }: WalletScreenProps) {
  const pendingMoney = pending.filter((p) => p.kind === "send" || p.kind === "addFunds");
  // `history` comes newest first from the core; Wallet keeps the moves of available.
  const activity = history.filter((entry) => entry.cash);

  return (
    <div className="demo-screen relative isolate mx-auto flex min-h-dvh w-full max-w-[402px] flex-col bg-bg-canvas">
      <div aria-hidden="true" className="demo-ticket-field pointer-events-none absolute inset-x-0 top-0 -z-10 h-[420px]" />
      <TitleBand title="Wallet" />
      <main id="main" className="flex flex-1 flex-col gap-24 px-16 pt-[68px] pb-[136px]">
        <ScreenTitle>Wallet</ScreenTitle>
        <FeedNote status={status} now={now ?? 0} />
        <section aria-labelledby="available-label" className="flex flex-col gap-8">
          <p id="available-label" className="type-wide-label text-text-secondary">
            Available (USDC)
          </p>
          <div className="@container flex flex-wrap items-center justify-between">
            <p className="type-wide-balance whitespace-nowrap text-text-primary" style={{ fontSize: fittingSize(dollars(account.available), 48) }}><Amount dots={6}>{dollars(account.available)}</Amount></p>
            <HideBalance />
          </div>
        </section>
        <ul aria-label="Actions" className="flex justify-center gap-32 py-8">
          {[
            { label: "Add funds", icon: "/app/icons/ui/plus.svg", onClick: onAddFunds },
            { label: "Send", icon: "/app/icons/ui/send.svg", onClick: onSend },
          ].map((action) => (
            <li key={action.label} className="w-[82px]">
              <button type="button" onClick={action.onClick} className="flex w-full flex-col items-center gap-8">
                <span className="demo-glass flex size-[54px] items-center justify-center rounded-full text-icon-primary">
                  <Glyph icon={action.icon} size={24} />
                </span>
                <span className="type-wide-label -mx-4 text-text-secondary">{action.label}</span>
              </button>
            </li>
          ))}
        </ul>
        <section aria-labelledby="balance-title" className="flex flex-col gap-12">
          <h2 id="balance-title" className="type-wide-section text-text-primary">
            Balance
          </h2>
          <dl className="flex flex-col gap-16">
            <Row term="Available" detail={dollars(account.available)} />
            {account.reservedForOrders.greaterThan(0) ? <Row term="Reserved for orders" detail={dollars(account.reservedForOrders)} /> : null}
            {account.heldWhileChecking.greaterThan(0) ? <Row term="Held while checking" detail={dollars(account.heldWhileChecking)} /> : null}
            <Row term="In positions" detail={dollars(account.marginInPositions)} />
            <Row term="Unrealised PnL" detail={signedDollars(account.unrealisedPnL)} />
            <Row term="Total equity" detail={dollars(account.equity)} />
          </dl>
        </section>
        <section aria-labelledby="usdc-title" className="flex flex-col gap-12">
          <h2 id="usdc-title" className="type-wide-section text-text-primary">
            USDC activity
          </h2>
          {activity.length === 0 && pendingMoney.length === 0 ? (
            <p className="type-wide-caption text-text-secondary">Add USDC to start trading.</p>
          ) : (
            <ul className="flex flex-col gap-16">
              {pendingMoney.map((item) => {
                const lines = pendingLines(item);
                const detail = item.kind === "send" ? `To ${shortAddress(item.address)} · Checking` : lines.detail;
                return (
                  <EntryRow
                    key={item.id}
                    mark={coinMark("USDC")}
                    title={lines.title}
                    value={lines.trailing}
                    tone="text-text-secondary"
                    detail={item.status === "stillChecking" ? "Still checking" : detail}
                    note={item.kind === "send" ? "Held" : "Pending"}
                  />
                );
              })}
              {activity.map((entry) =>
                entry.cash ? (
                  <EntryRow
                    key={entry.id}
                    mark={coinMark(entry.asset ?? "USDC")}
                    title={entry.cash.title}
                    value={entry.cash.value}
                    detail={entry.cash.detail}
                    time={now === undefined ? undefined : relativeTime(entry.at, now)}
                    note={entry.cash.note}
                  />
                ) : null,
              )}
            </ul>
          )}
        </section>
      </main>
      <Dock selected="wallet" onTab={onTab} onNewTrade={onNewTrade} />
    </div>
  );
}

function Row({ term, detail }: { readonly term: string; readonly detail: string }) {
  return (
    <div className="flex items-center justify-between gap-16">
      <dt className="type-wide-label text-text-secondary">{term}</dt>
      <dd className="type-wide-label text-right text-text-primary">
        <Amount>{detail}</Amount>
      </dd>
    </div>
  );
}
