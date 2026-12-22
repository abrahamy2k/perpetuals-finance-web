"use client";

import type { PendingWrite } from "@/core/pending";
import { pendingLines } from "@/core/pending";
import { shortAddress } from "@/core/send";
import type { ReactNode } from "react";
import { useState } from "react";
import { coinMark } from "@/core/coinIcons";
import { dollars, signedDollars } from "@/core/format";
import type { HistoryEntry } from "@/core/history";
import { relativeTime } from "@/core/history";
import type { AccountSummary } from "@/core/position";
import { CoinMark } from "./CoinMark";
import type { Tab } from "./Dock";
import { Dock } from "./Dock";
import { ScreenTitle, TitleBand } from "./ScreenTitle";
import { Glyph } from "./Glyph";

export interface WalletScreenProps {
  readonly account: AccountSummary;
  readonly history: readonly HistoryEntry[];
  /** For the relative time on every activity row. */
  readonly now?: number | undefined;
  readonly onAddFunds: () => void;
  readonly onSend: () => void;
  readonly onTab: (tab: Tab) => void;
  readonly onNewTrade: () => void;
  /** Sends and credits still being checked: on top of the activity. */
  readonly pending?: readonly PendingWrite[] | undefined;
  /** First line under the title: the example prices note. */
  readonly note?: ReactNode;
}

/** Wallet: available, Add funds and Send, the balance, USDC activity. */
export function WalletScreen({ account, history, now, onAddFunds, onSend, onTab, onNewTrade, pending = [], note }: WalletScreenProps) {
  const pendingMoney = pending.filter((p) => p.kind === "send" || p.kind === "addFunds");
  const [hidden, setHidden] = useState(false);
  const canSend = account.available.greaterThan(0);
  // `history` comes newest first from the core; Wallet keeps the moves of available.
  const activity = history.filter((entry) => entry.cash);

  return (
    <div className="demo-screen relative isolate mx-auto flex min-h-dvh w-full max-w-[402px] flex-col bg-bg-canvas">
      <div aria-hidden="true" className="demo-ticket-field pointer-events-none absolute inset-x-0 top-0 -z-10 h-[420px]" />
      <TitleBand title="Wallet" />
      <main id="main" className="flex flex-1 flex-col gap-24 px-16 pt-[68px] pb-[136px]">
        <ScreenTitle>Wallet</ScreenTitle>
        {note}
        <section aria-labelledby="available-label" className="flex flex-col gap-8">
          <p id="available-label" className="type-wide-label text-text-secondary">
            Available (USDC)
          </p>
          <div className="flex items-center justify-between">
            <p className="type-wide-balance text-text-primary">{hidden ? <span aria-label="Balance hidden">••••••</span> : dollars(account.available)}</p>
            <button
              type="button"
              onClick={() => setHidden((value) => !value)}
              aria-pressed={hidden}
              aria-label={hidden ? "Show balance" : "Hide balance"}
              className="flex size-44 items-center justify-end rounded-full"
            >
              <span className="flex size-32 items-center justify-center rounded-full bg-[rgba(120,120,128,0.16)] text-icon-primary">
                <Glyph icon="/app/icons/ui/eye.svg" size={20} />
              </span>
            </button>
          </div>
        </section>
        <ul aria-label="Actions" className="flex justify-center gap-32 py-8">
          {[
            { label: "Add funds", icon: "/app/icons/ui/plus.svg", onClick: onAddFunds, disabled: false },
            { label: "Send", icon: "/app/icons/ui/send.svg", onClick: onSend, disabled: !canSend },
          ].map((action) => (
            <li key={action.label} className="w-[82px]">
              <button type="button" onClick={action.onClick} disabled={action.disabled} className="flex w-full flex-col items-center gap-8 disabled:opacity-40">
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
                  <li key={item.id} className="flex items-center justify-between gap-12">
                    <span className="flex min-w-0 flex-1 items-center gap-12">
                      <CoinMark mark={coinMark("USDC")} size={32} />
                      <span className="flex min-w-0 flex-col">
                        <span className="type-wide-label text-text-primary">{lines.title}</span>
                        <span className="type-wide-caption truncate text-text-secondary">
                          {item.status === "stillChecking" ? "Still checking" : detail}
                        </span>
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end whitespace-nowrap">
                      <span className="type-wide-label text-text-secondary">{lines.trailing}</span>
                      <span className="type-wide-caption text-text-secondary">{item.kind === "send" ? "Held" : "Pending"}</span>
                    </span>
                  </li>
                );
              })}
              {activity.map((entry) =>
                entry.cash ? (
                  <li key={entry.id} className="flex items-center justify-between gap-12">
                    <span className="flex min-w-0 flex-1 items-center gap-12">
                      <CoinMark mark={coinMark(entry.asset ?? "USDC")} size={32} />
                      <span className="flex min-w-0 flex-col">
                        <span className="type-wide-label break-words text-text-primary">{entry.cash.title}</span>
                        <span className="type-wide-caption flex min-w-0 text-text-secondary">
                          <span className="truncate">{entry.cash.detail}</span>
                          {now === undefined ? null : <span className="shrink-0 whitespace-pre">{` · ${relativeTime(entry.at, now)}`}</span>}
                        </span>
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end whitespace-nowrap">
                      <span className="type-wide-label text-text-primary">{entry.cash.value}</span>
                      <span className="type-wide-caption text-text-secondary">{entry.cash.note}</span>
                    </span>
                  </li>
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
      <dd className="type-wide-label text-right text-text-primary">{detail}</dd>
    </div>
  );
}
