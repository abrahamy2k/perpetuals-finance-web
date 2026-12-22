"use client";

import Image from "next/image";
import { useState } from "react";
import type { Decimal } from "@/core/decimal";
import type { HomeAction } from "@/core/home";
import { awayCardLinkName, homeActions, homeCaption } from "@/core/home";
import { dollars, leverage, price, signedPercent } from "@/core/format";
import type { LiveMarket } from "@/core/live";
import { gainersAndLosers } from "@/core/live";
import type { AccountSummary } from "@/core/position";
import { CoinMark } from "./CoinMark";
import { asNow } from "./MarketPicker";
import type { Tab } from "./Dock";
import { Dock } from "./Dock";
import { useEntrance } from "./entrance";
import { DangerGlyph } from "./Sheet";
import { Glyph } from "./Glyph";
import { FeedErrorNote } from "./StaleNote";
import type { RewardCard } from "@/core/rewards";
import { RewardsCarousel } from "./RewardsCarousel";

/** Markets shown on Home, in the order of the approved frame (Home / Overview / Default). */
const HOME_MARKETS = [
  { symbol: "BTC-USD", subtitle: "Bitcoin" },
  { symbol: "ETH-USD", subtitle: "Ethereum" },
  { symbol: "XRP-USD", subtitle: "XRP" },
  { symbol: "SOL-USD", subtitle: "Solana" },
  { symbol: "DOGE-USD", subtitle: "Dogecoin" },
  { symbol: "TRX-USD", subtitle: "Tron" },
  { symbol: "LTC-USD", subtitle: "Litecoin" },
] as const;

/** Home actions with a balance. Icons are the Tabler set in /app/icons/ui, swappable here. */
const ACTIONS = [
  { key: "addFunds", label: "Add funds", icon: "/app/icons/ui/plus.svg" },
  { key: "send", label: "Send", icon: "/app/icons/ui/send.svg" },
  { key: "trade", label: "Trade", icon: "/app/icons/ui/trade.svg" },
] as const;


function Change({ value }: { readonly value: Decimal | undefined }) {
  if (value === undefined) return null;
  const tone = value.isZero() ? "text-text-secondary" : value.isPositive() ? "text-text-gain" : "text-text-loss";
  return <span className={`type-wide-change ${tone}`}>{signedPercent(value)}</span>;
}

function SectionTitle({ id, children }: { readonly id: string; readonly children: string }) {
  return (
    <h2 id={id} className="type-wide-section px-16 text-text-primary">
      {children}
    </h2>
  );
}

function Mover({ market, onOpen }: { readonly market: LiveMarket; readonly onOpen: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex items-center gap-8 rounded-[12px] text-left focus-visible:outline-2 focus-visible:outline-brand-accent"
      >
        <CoinMark mark={market.mark} size={32} />
        <span className="flex flex-col">
          <span className="type-wide-ticker text-text-primary">{market.baseAsset}</span>
          <Change value={market.change24h} />
        </span>
      </button>
    </li>
  );
}

function MarketRow({ market, subtitle, onOpen }: { readonly market: LiveMarket; readonly subtitle: string; readonly onOpen: () => void }) {
  return (
    <li className="px-16">
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full items-center justify-between rounded-[12px] text-left focus-visible:outline-2 focus-visible:outline-brand-accent"
      >
        <span className="flex items-center gap-12">
          <CoinMark mark={market.mark} size={36} />
          <span className="flex flex-col">
            <span className="flex items-end gap-4">
              <span className="type-wide-ticker text-text-primary">{market.baseAsset}</span>
              <span className="type-label-tag pb-4 text-text-primary">{leverage(market.maxLeverage)}</span>
            </span>
            <span className="type-wide-caption text-text-secondary">{subtitle}</span>
          </span>
        </span>
        <span className="flex flex-col items-end gap-4 text-right">
          <span className="type-wide-price text-text-primary">{price(market.price)}</span>
          <Change value={market.change24h} />
        </span>
      </button>
    </li>
  );
}

export interface HomeScreenProps {
  readonly markets: ReadonlyMap<string, LiveMarket>;
  /** What the gainers and losers are ordered by, when that is refreshed less often than the prices. */
  readonly ranking?: ReadonlyMap<string, LiveMarket> | undefined;
  readonly account: AccountSummary;
  /** The reward cards as the account stands: "Trade XRP", then "Paid" (src/core/rewards.ts). */
  readonly rewards: readonly RewardCard[];
  readonly onAction: (action: HomeAction) => void;
  readonly onTab: (tab: Tab) => void;
  readonly onOpenMarket: (symbol: string) => void;
  /**
   * The one line under the actions: the riskiest position in Danger, then an unseen
   * away event, then Caution. While prices are delayed the risk line says so and opens the position as a whole.
   */
  readonly line?: HomeLine | undefined;
  /** Prices delayed or not updating: the status banner, first in the layout. */
  readonly status?: HomeStatus | undefined;
  /** "Last updated 2 min ago.", under the available caption while delayed. */
  readonly lastUpdated?: string | undefined;
  /** Card / WhileYouWereAway: what ended while the app was closed, until View. */
  readonly awayCard?: { readonly text: string; readonly count: number; readonly onView: () => void } | undefined;
}

export type HomeStatus = { readonly kind: "stale" } | { readonly kind: "error"; readonly onRetry: () => void };

export type HomeLine =
  | {
      readonly kind: "risk";
      readonly state: "caution" | "danger";
      readonly ticker: string;
      readonly side: "long" | "short";
      readonly distance: string;
      readonly liquidation: string;
      /** Caution's threshold, for the label ("under 5% to liquidation"). */
      readonly threshold: string;
      readonly delayed: boolean;
      readonly lastUpdated?: string | undefined;
      /** Add margin (Danger) or View (Caution). */
      readonly onAction: () => void;
      /** While delayed the whole line opens the position. */
      readonly onOpen: () => void;
    }
  | {
      readonly kind: "away";
      /** "DOGE liquidated · $0.00 back", or "2 positions closed". */
      readonly text: string;
      /** The full sentence, for the label and the one announcement. */
      readonly sentence: string;
      readonly liquidated: boolean;
      readonly onView: () => void;
    };

/** What the line's slot says to assistive tech, and the one sentence spoken when the slot changes state. */
function lineLabel(line: HomeLine): string {
  if (line.kind === "away") return line.sentence;
  const what = `${line.ticker} ${line.side}, ${line.distance} to liquidation.`;
  const state = line.state === "danger" ? "Danger." : `Caution, ${line.threshold}.`;
  return `${state} ${what}${line.delayed ? ` Prices delayed${line.lastUpdated ? `, ${line.lastUpdated.replace(/^Last/, "last").replace(/\.$/, "")}` : ""}.` : ""}`;
}

function lineAnnouncement(line: HomeLine | undefined): string {
  if (!line) return "";
  if (line.kind === "away") return line.sentence;
  return line.state === "danger"
    ? `${line.ticker} ${line.side} entered Danger. ${line.distance} to liquidation at ${line.liquidation}.`
    : `${line.ticker} ${line.side} entered Caution. ${line.distance} to liquidation.`;
}

/** Home / Overview / Default. With a balance: Add funds, Send and Trade; at $0, Add funds only. */
export function HomeScreen({ markets, ranking = markets, account, rewards, onAction, onTab, onOpenMarket, line, status, lastUpdated, awayCard }: HomeScreenProps) {
  const [hidden, setHidden] = useState(false);
  const caption = homeCaption(account.equity, account.available);
  // The line is not a live region: the figure updates silently. Only a change of what the slot says speaks, once.
  const slotKey = line ? (line.kind === "away" ? `away:${line.text}` : `${line.state}:${line.ticker}`) : "none";
  const [spoken, setSpoken] = useState({ key: slotKey, text: "" });
  if (spoken.key !== slotKey) setSpoken({ key: slotKey, text: lineAnnouncement(line) });
  const movers = gainersAndLosers([...ranking.values()]);
  const gainers = asNow(movers.gainers, markets);
  const losers = asNow(movers.losers, markets);
  // The entrance from the splash: the blocks that are there, in reading order, and the dock after them.
  const enter = useEntrance();
  const blocks = ["equity", status ? "status" : "", "actions", awayCard ? "away" : "", line ? "line" : "", "rewards", "movers", "banner", "markets"].filter(Boolean);
  const turn = (block: string) => enter(blocks.indexOf(block));
  const homeMarkets = HOME_MARKETS.flatMap(({ symbol, subtitle }) => {
    const market = markets.get(symbol);
    return market ? [{ market, subtitle }] : [];
  });

  return (
    <div className="demo-screen relative isolate mx-auto min-h-dvh w-full max-w-[402px] overflow-x-clip bg-bg-canvas">
      <div aria-hidden="true" className="demo-field demo-field-edges pointer-events-none absolute inset-x-0 top-0 -z-10 h-[1570px]">
        <Image src="/app/bg-home-top.png" alt="" width={402} height={650} priority className="absolute top-0 left-0 w-full" />
        <Image src="/app/bg-home-middle.png" alt="" width={402} height={305} className="absolute top-[699px] left-0 w-full" />
        <Image src="/app/bg-home-bottom.png" alt="" width={402} height={558} className="absolute top-[988px] left-0 w-full" />
        <span className="demo-scrim-header absolute top-[133px] left-0 h-[413px] w-full" />
        <span className="demo-scrim-markets absolute top-[1172px] left-0 h-[307px] w-full" />
      </div>

      <main id="main" className="flex flex-col items-center gap-24 pt-[71px] pb-[136px]">
        <h1 className="sr-only">Home</h1>
        <span role="status" aria-live="polite" className="sr-only">
          {spoken.text}
        </span>
        <section aria-labelledby="equity-label" {...turn("equity")} className="flex w-[370px] max-w-[calc(100%-32px)] flex-col gap-8">
          <p id="equity-label" className="type-wide-label text-text-secondary">
            Total equity (USDC)
          </p>
          <div className="flex items-center justify-between">
            <p className="type-wide-balance text-text-primary" aria-live="off">
              {hidden ? <span aria-label="Balance hidden">••••••</span> : dollars(account.equity)}
            </p>
            <button
              type="button"
              onClick={() => setHidden((value) => !value)}
              aria-pressed={hidden}
              aria-label={hidden ? "Show balance" : "Hide balance"}
              className="flex size-44 items-center justify-end rounded-full"
            >
              <span className="flex size-32 items-center justify-center rounded-full bg-[rgba(120,120,128,0.16)] text-icon-primary">
                <span
                  className="demo-icon size-20"
                  style={{ maskImage: "url(/app/icons/ui/eye.svg)", WebkitMaskImage: "url(/app/icons/ui/eye.svg)" }}
                  aria-hidden="true"
                />
              </span>
            </button>
          </div>
          {caption ? (
            <p className="type-wide-label text-text-secondary">{hidden ? <><span aria-label="Available hidden">••••</span> available</> : caption}</p>
          ) : null}
          {lastUpdated ? <p className="type-wide-label -mt-4 text-text-secondary">{lastUpdated}</p> : null}
        </section>

        {status?.kind === "error" ? (
          <div {...turn("status")} className="w-[370px] max-w-[calc(100%-32px)]">
            <FeedErrorNote onRetry={status.onRetry} />
          </div>
        ) : null}
        {status?.kind === "stale" ? (
          <p {...turn("status")} className="demo-note type-wide-caption flex w-[370px] max-w-[calc(100%-32px)] gap-8 rounded-[16px] px-16 py-12 text-text-primary">
            <Glyph icon="/app/icons/ui/clock.svg" size={16} className="mt-2 shrink-0 text-text-secondary" />
            Prices are delayed. Reconnecting.
          </p>
        ) : null}
        {/* On a narrow screen the gaps give way before the labels: each keeps its 82 px column down to 294 px. */}
        <ul
          aria-label="Actions"
          {...turn("actions")}
          className="mt-24 flex w-[370px] max-w-[calc(100%-32px)] justify-center gap-[clamp(8px,calc((100%-246px)/2),32px)]"
        >
          {ACTIONS.filter((action) => homeActions(account.equity).includes(action.key)).map((action) => (
            <li key={action.label} className="w-[82px] min-[294px]:shrink-0">
              <button type="button" onClick={() => onAction(action.key)} className="group flex w-full flex-col items-center gap-8">
                <span className="demo-glass flex size-[54px] items-center justify-center rounded-full text-icon-primary">
                  <span
                    className="demo-icon size-24"
                    style={{ maskImage: `url(${action.icon})`, WebkitMaskImage: `url(${action.icon})` }}
                    aria-hidden="true"
                  />
                </span>
                {/* "Add funds" is as wide as its column, so the label may use 4 px of the gap on each side. */}
                <span className="type-wide-label -mx-4 text-text-secondary">{action.label}</span>
              </button>
            </li>
          ))}
        </ul>

        {awayCard ? (
          <section
            aria-labelledby="away-title"
            {...turn("away")}
            className="flex w-[370px] max-w-[calc(100%-32px)] flex-col gap-8 rounded-[16px] bg-bg-raised px-16 py-12"
          >
            <h2 id="away-title" className="type-wide-card-title text-text-primary">
              While you were away
            </h2>
            <p className="type-wide-label text-text-secondary">{awayCard.text}</p>
            <button
              type="button"
              onClick={awayCard.onView}
              aria-label={awayCardLinkName(awayCard.count)}
              className="type-brand-link min-h-44 self-start text-brand-accent-soft"
            >
              View
            </button>
          </section>
        ) : null}
        {line ? (
          <div {...turn("line")} className="flex w-full justify-center">
            <HomeLineRow line={line} />
          </div>
        ) : null}

        <section aria-labelledby="rewards-title" {...turn("rewards")} className="flex w-full flex-col gap-12">
          <SectionTitle id="rewards-title">Your rewards</SectionTitle>
          <RewardsCarousel rewards={rewards} onOpen={onOpenMarket} />
        </section>

        <div {...turn("movers")} className="flex w-full flex-col gap-48">
          {/* On a day when nothing rose, or nothing fell, that list is not there. */}
          {gainers.length > 0 ? (
          <section aria-labelledby="gainers-title" className="flex flex-col gap-20">
            <SectionTitle id="gainers-title">Top gainers</SectionTitle>
            <ul className="grid grid-cols-[repeat(3,max-content)] justify-between gap-x-8 px-16 max-[380px]:px-12">
              {gainers.map((market) => (
                <Mover key={market.symbol} market={market} onOpen={() => onOpenMarket(market.symbol)} />
              ))}
            </ul>
          </section>
          ) : null}
          {losers.length > 0 ? (
          <section aria-labelledby="losers-title" className="flex flex-col gap-20">
            <SectionTitle id="losers-title">Top losers</SectionTitle>
            <ul className="grid grid-cols-[repeat(3,max-content)] justify-between gap-x-8 px-16 max-[380px]:px-12">
              {losers.map((market) => (
                <Mover key={market.symbol} market={market} onOpen={() => onOpenMarket(market.symbol)} />
              ))}
            </ul>
          </section>
          ) : null}
        </div>

        <section
          aria-labelledby="banner-title"
          {...turn("banner")}
          className="demo-glass-card relative h-[116px] w-[370px] max-w-[calc(100%-32px)] rounded-[24px]"
        >
          <button
            type="button"
            onClick={() => onOpenMarket("ETH-USD")}
            aria-label="Trade ETH perpetuals, open ETH-USD"
            className="absolute inset-0 z-10 rounded-[24px] focus-visible:outline-2 focus-visible:outline-brand-accent"
          />
          <div className="absolute top-[24px] left-16 flex flex-col gap-8">
            <h2 id="banner-title" className="type-wide-banner text-text-primary">
              Trade ETH perpetuals
            </h2>
            <p className="type-wide-label text-text-secondary">
              Long or short ETH-USD
              <br />
              from $10 of margin.
            </p>
          </div>
          <Image src="/app/banner-eth.png" alt="" width={95} height={105} className="absolute top-4 right-[19px] rounded-[12px]" />
        </section>

        <section aria-labelledby="markets-title" {...turn("markets")} className="flex w-full flex-col gap-32">
          <div className="flex items-center justify-between pr-8">
            <SectionTitle id="markets-title">Markets</SectionTitle>
            <button
              type="button"
              onClick={() => onTab("markets")}
              aria-label="View all markets"
              className="type-brand-link flex min-h-44 items-center rounded-[12px] px-8 text-brand-accent-soft focus-visible:outline-2 focus-visible:outline-brand-accent"
            >
              View all
            </button>
          </div>
          <ul className="flex flex-col gap-32">
            {homeMarkets.map(({ market, subtitle }) => (
              <MarketRow key={market.symbol} market={market} subtitle={subtitle} onOpen={() => onOpenMarket(market.symbol)} />
            ))}
          </ul>
        </section>
      </main>

      <Dock selected="home" onTab={onTab} onNewTrade={() => onAction("trade")} enter={enter(blocks.length)} />
    </div>
  );
}

/**
 * Home's one line: `Wide/Label` with the ticker in
 * `Wide/Card Title`, the Danger triangle only for Danger and a liquidation. Delayed, the whole line is the
 * button and ends in a chevron, because Add margin would start a write while writes are paused.
 */
function HomeLineRow({ line }: { readonly line: HomeLine }) {
  const box = "flex min-h-44 w-[370px] max-w-[calc(100%-32px)] items-center justify-between gap-8 rounded-[16px] bg-bg-raised py-4 pr-4 pl-16";
  const label = lineLabel(line);
  if (line.kind === "away") {
    return (
      <div data-kind="away" className={box}>
        <p className={`type-wide-label flex min-w-0 items-center gap-8 whitespace-nowrap ${line.liquidated ? "text-text-primary" : "text-text-secondary"}`}>
          {line.liquidated ? <DangerGlyph className="shrink-0" /> : null}
          <span aria-hidden="true">{line.text}</span>
          <span className="sr-only">{label}</span>
        </p>
        <button type="button" onClick={line.onView} className="type-brand-link min-h-44 shrink-0 px-12 text-brand-accent-soft">
          View
        </button>
      </div>
    );
  }
  const danger = line.state === "danger";
  const text = (
    <span className={`type-wide-label flex min-w-0 items-center gap-8 whitespace-nowrap ${danger ? "text-text-primary" : "text-text-secondary"}`}>
      {danger ? <DangerGlyph className="shrink-0" /> : null}
      <span aria-hidden="true">
        <span className="type-wide-card-title">{line.ticker}</span> {line.distance} to liquidation{line.delayed ? ", delayed" : ""}
      </span>
    </span>
  );
  if (line.delayed) {
    // The name keeps the visible words and adds the state before them and the age after them.
    return (
      <button type="button" data-state={line.state} data-delayed="true" onClick={line.onOpen} className={`${box} pr-16 text-left`}>
        <span className={`type-wide-label flex min-w-0 items-center gap-8 whitespace-nowrap ${danger ? "text-text-primary" : "text-text-secondary"}`}>
          {danger ? <DangerGlyph className="shrink-0" /> : null}
          <span className="sr-only">{danger ? "Danger. " : `Caution, ${line.threshold}. `}</span>
          <span>
            <span className="type-wide-card-title">{line.ticker}</span> {line.distance} to liquidation, delayed
          </span>
          <span className="sr-only">{line.lastUpdated ? `. ${line.lastUpdated}` : ""}</span>
        </span>
        <Glyph icon="/app/icons/ui/chevron-left.svg" size={16} className="shrink-0 rotate-180 text-text-secondary" />
      </button>
    );
  }
  return (
    <div data-state={line.state} className={box}>
      <p className="min-w-0">
        {text}
        <span className="sr-only">{label}</span>
      </p>
      <button
        type="button"
        onClick={line.onAction}
        aria-label={danger ? `Add margin to ${line.ticker}` : `View ${line.ticker}`}
        className="type-brand-link min-h-44 shrink-0 px-12 text-brand-accent-soft"
      >
        {danger ? "Add margin" : "View"}
      </button>
    </div>
  );
}
