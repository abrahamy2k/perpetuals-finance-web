"use client";

import Image from "next/image";
import { useState } from "react";
import type { Decimal } from "@/core/decimal";
import { dollars, leverage, price, signedPercent } from "@/core/format";
import type { LiveMarket } from "@/core/live";
import { gainersAndLosers } from "@/core/live";
import type { AccountSummary } from "@/core/position";
import { CoinMark } from "./CoinMark";
import type { Tab } from "./Dock";
import { Dock } from "./Dock";
import { DangerGlyph } from "./Sheet";

/** Markets shown on Home, in the order of the approved frame (Home / Overview / Default, 1473:5024). */
const HOME_MARKETS = [
  { symbol: "BTC-USD", subtitle: "Bitcoin" },
  { symbol: "ETH-USD", subtitle: "Ethereum" },
  { symbol: "XRP-USD", subtitle: "XRP" },
  { symbol: "SOL-USD", subtitle: "Solana" },
  { symbol: "DOGE-USD", subtitle: "DOGE" },
  { symbol: "TRX-USD", subtitle: "Tron" },
  { symbol: "LTC-USD", subtitle: "Litecoin" },
] as const;

/** Rewards (flows.md §7): paid in USDC, once per account; art is Abraham's approved renders. */
const REWARDS = [
  { amount: "+5 USDC", label: "Trade XRP", art: "/app/reward-xrp.png", width: 72.5, height: 72, flip: false },
  { amount: "+10 USDC", label: "Trade JUP", art: "/app/reward-jup.png", width: 68.5, height: 72, flip: false },
  { amount: "+15 USDC", label: "Trade ETH", art: "/app/banner-eth.png", width: 65, height: 72, flip: true },
  { amount: "+10 USDC", label: "Trade DOT", art: "/app/reward-dot.png", width: 63.3, height: 72, flip: false },
] as const;

/** Home actions with a balance (brief 14). Icons are Abraham's Tabler set in /app/icons/ui, swappable here. */
const ACTIONS = [
  { key: "addFunds", label: "Add funds", icon: "/app/icons/ui/plus.svg" },
  { key: "send", label: "Send", icon: "/app/icons/ui/send.svg" },
  { key: "trade", label: "Trade", icon: "/app/icons/ui/trade.svg" },
] as const;

export type HomeAction = (typeof ACTIONS)[number]["key"];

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
        <CoinMark mark={market.mark} size={36} />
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
  readonly account: AccountSummary;
  readonly onAction: (action: HomeAction) => void;
  readonly onTab: (tab: Tab) => void;
  readonly onOpenMarket: (symbol: string) => void;
  /** The riskiest position in Danger, if any: one compact line under the actions (flows.md §2). */
  readonly danger?: { readonly text: string; readonly onAddMargin: () => void } | undefined;
}

/** Home / Overview / Default. With a balance: Add funds, Send and Trade; at $0, Add funds only (flows.md §8). */
export function HomeScreen({ markets, account, onAction, onTab, onOpenMarket, danger }: HomeScreenProps) {
  const [hidden, setHidden] = useState(false);
  const list = [...markets.values()];
  const { gainers, losers } = gainersAndLosers(list);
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

      <main id="main" className="flex flex-col items-center gap-32 pt-[99px] pb-[136px]">
        <h1 className="sr-only">Home</h1>
        <section aria-labelledby="equity-label" className="flex w-[370px] max-w-[calc(100%-32px)] flex-col gap-8">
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
        </section>

        <ul aria-label="Actions" className="flex w-[370px] max-w-[calc(100%-32px)] justify-center gap-32 py-20">
          {ACTIONS.filter((action) => account.equity.greaterThan(0) || action.key === "addFunds").map((action) => (
            <li key={action.label} className="w-[82px]">
              <button type="button" onClick={() => onAction(action.key)} className="group flex w-full flex-col items-center gap-8">
                <span className="demo-glass flex size-[54px] items-center justify-center rounded-full text-icon-primary">
                  <span
                    className="demo-icon size-24"
                    style={{ maskImage: `url(${action.icon})`, WebkitMaskImage: `url(${action.icon})` }}
                    aria-hidden="true"
                  />
                </span>
                <span className="type-wide-label text-text-secondary">{action.label}</span>
              </button>
            </li>
          ))}
        </ul>

        {danger ? (
          <p
            role="status"
            className="demo-note -mt-16 flex w-[370px] max-w-[calc(100%-32px)] items-center justify-between gap-12 rounded-[16px] py-4 pr-4 pl-16"
          >
            <span className="type-wide-label flex items-center gap-8 whitespace-nowrap text-text-primary">
              <DangerGlyph />
              {danger.text}
            </span>
            <button type="button" onClick={danger.onAddMargin} className="type-brand-link min-h-44 shrink-0 px-12 text-brand-accent-soft">
              Add margin
            </button>
          </p>
        ) : null}

        <section aria-labelledby="rewards-title" className="flex w-full flex-col gap-12">
          <SectionTitle id="rewards-title">Your rewards</SectionTitle>
          <div
            role="group"
            aria-label="Rewards, scrolls sideways"
            tabIndex={0}
            className="demo-rail overflow-x-auto rounded-[24px] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand-accent"
          >
            <ul className="flex h-[107px] w-max items-center gap-12 px-16">
              {REWARDS.map((reward) => (
                <li key={reward.label} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenMarket(`${reward.label.replace("Trade ", "")}-USD`)}
                    className="demo-glass-card flex items-center gap-4 rounded-[24px] py-8 pr-16 pl-4 text-left focus-visible:outline-2 focus-visible:outline-brand-accent"
                  >
                    <Image
                      src={reward.art}
                      alt=""
                      width={Math.round(reward.width)}
                      height={reward.height}
                      className={reward.flip ? "-scale-x-100" : undefined}
                      style={{ width: reward.width, height: reward.height, objectFit: "cover" }}
                    />
                    <span className="flex flex-col gap-8">
                      <span className="type-wide-card-title text-text-primary">{reward.amount}</span>
                      <span className="type-wide-caption text-text-secondary">{reward.label}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <div className="flex w-full flex-col gap-48">
          <section aria-labelledby="gainers-title" className="flex flex-col gap-20">
            <SectionTitle id="gainers-title">Top gainers</SectionTitle>
            <ul className="grid grid-cols-[repeat(3,max-content)] justify-between gap-x-16 px-16 min-[402px]:justify-start min-[402px]:gap-x-32">
              {gainers.map((market) => (
                <Mover key={market.symbol} market={market} onOpen={() => onOpenMarket(market.symbol)} />
              ))}
            </ul>
          </section>
          <section aria-labelledby="losers-title" className="flex flex-col gap-20">
            <SectionTitle id="losers-title">Top losers</SectionTitle>
            <ul className="grid grid-cols-[repeat(3,max-content)] justify-between gap-x-16 px-16 min-[402px]:justify-start min-[402px]:gap-x-32">
              {losers.map((market) => (
                <Mover key={market.symbol} market={market} onOpen={() => onOpenMarket(market.symbol)} />
              ))}
            </ul>
          </section>
        </div>

        <section
          aria-labelledby="banner-title"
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

        <section aria-labelledby="markets-title" className="flex w-full flex-col gap-32">
          <SectionTitle id="markets-title">Markets</SectionTitle>
          <ul className="flex flex-col gap-32">
            {homeMarkets.map(({ market, subtitle }) => (
              <MarketRow key={market.symbol} market={market} subtitle={subtitle} onOpen={() => onOpenMarket(market.symbol)} />
            ))}
          </ul>
        </section>
      </main>

      <Dock selected="home" onTab={onTab} onNewTrade={() => onAction("trade")} />
    </div>
  );
}
