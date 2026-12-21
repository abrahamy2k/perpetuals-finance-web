"use client";

import { useState } from "react";
import { coinMark } from "@/core/coinIcons";
import { dollars, signedDollars } from "@/core/format";
import type { HistoryEntry } from "@/core/history";
import { relativeTime } from "@/core/history";
import type { AccountSummary } from "@/core/position";
import { CoinMark } from "./CoinMark";
import type { Tab } from "./Dock";
import { Dock } from "./Dock";
import { Glyph } from "./Glyph";

export interface WalletScreenProps {
  readonly account: AccountSummary;
  readonly history: readonly HistoryEntry[];
  /** For the relative time on every activity row (flows.md §7). */
  readonly now?: number | undefined;
  readonly onAddFunds: () => void;
  readonly onSend: () => void;
  readonly onTab: (tab: Tab) => void;
  readonly onNewTrade: () => void;
}

/** W1 Wallet (Figma 1513:3048, Empty 1513:3297): available, Add funds and Send, the balance, USDC activity. */
export function WalletScreen({ account, history, now, onAddFunds, onSend, onTab, onNewTrade }: WalletScreenProps) {
  const [hidden, setHidden] = useState(false);
  const canSend = account.available.greaterThan(0);
  // This visit's moves first, newest on top; then the seeded ledger in the order of Figma 1513:3048.
  const activity = [
    ...history.filter((entry) => entry.cash && !entry.id.startsWith("h-")),
    ...history.filter((entry) => entry.cash && entry.id.startsWith("h-")).toReversed(),
  ];

  return (
    <div className="demo-screen relative isolate mx-auto flex min-h-dvh w-full max-w-[402px] flex-col bg-bg-canvas">
      <div aria-hidden="true" className="demo-ticket-field pointer-events-none absolute inset-x-0 top-0 -z-10 h-[420px]" />
      <main id="main" className="flex flex-1 flex-col gap-24 px-16 pt-[72px] pb-[136px]">
        <h1 className="type-title-sheet text-center text-text-primary">Wallet</h1>
        <section aria-labelledby="available-label" className="flex flex-col gap-8 pt-16">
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
                <span className="type-wide-label text-text-secondary">{action.label}</span>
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
            <Row term="In positions" detail={dollars(account.marginInPositions)} />
            <Row term="Unrealised PnL" detail={signedDollars(account.unrealisedPnL)} />
            <Row term="Total equity" detail={dollars(account.equity)} />
          </dl>
        </section>
        <section aria-labelledby="usdc-title" className="flex flex-col gap-12">
          <h2 id="usdc-title" className="type-wide-section text-text-primary">
            USDC activity
          </h2>
          {activity.length === 0 ? (
            <p className="type-wide-caption text-text-secondary">Add USDC to start trading.</p>
          ) : (
            <ul className="flex flex-col gap-16">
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
