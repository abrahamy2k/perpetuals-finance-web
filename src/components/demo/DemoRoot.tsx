"use client";

import { useEffect, useState } from "react";
import type { AddFundsOutcome } from "@/core/addFunds";
import type { Decimal } from "@/core/decimal";
import { ZERO } from "@/core/decimal";
import { DEMO_AVAILABLE, DEMO_POSITIONS, DEMO_RULES, DEMO_SOL_STATS } from "@/core/demoData";
import { dollars, leverage, price, riskPercent, signedDollars } from "@/core/format";
import { sortedByRisk } from "@/core/risk";
import type { HistoryEntry } from "@/core/history";
import { cashAmount, seededHistory } from "@/core/history";
import type { VenueAnswer, WriteAnswer } from "@/core/orderAnswer";
import type { OrderOutcome } from "@/core/orderFlow";
import type { CloseEstimate } from "@/core/position";
import type { SendOutcome } from "@/core/send";
import { shortAddress } from "@/core/send";
import type { OrderPreview } from "@/core/ticket";
import { rememberedLeverage } from "@/core/ticket";
import type { AutoClose, Position } from "@/core/types";
import { AddFundsSheet } from "./AddFundsSheet";
import { AddMarginSheet } from "./AddMarginSheet";
import { AutoCloseSheet } from "./AutoCloseSheet";
import { CloseSheet } from "./CloseSheet";
import type { Tab } from "./Dock";
import type { HomeAction } from "./HomeScreen";
import { HomeScreen } from "./HomeScreen";
import { MarketDetail } from "./MarketDetail";
import { MarketPicker } from "./MarketPicker";
import { MarketsScreen } from "./MarketsScreen";
import type { ClosedSummary } from "./PositionDetail";
import { PositionDetail } from "./PositionDetail";
import type { LimitOrder } from "./PositionsScreen";
import { PositionsScreen } from "./PositionsScreen";
import { SendSheet } from "./SendSheet";
import { TicketScreen } from "./TicketScreen";
import type { FeedMode } from "./useDemoSession";
import { useDemoSession } from "./useDemoSession";
import { checkTrigger } from "@/core/triggers";
import { WalletScreen } from "./WalletScreen";

type Screen =
  | { readonly name: "home" }
  | { readonly name: "positions"; readonly focus?: "orders" }
  | { readonly name: "position"; readonly id: string }
  | { readonly name: "ticket"; readonly symbol: string; readonly direction: "long" | "short" }
  | { readonly name: "markets" }
  | { readonly name: "market"; readonly symbol: string; readonly back: "home" | "markets" }
  | { readonly name: "wallet" };

type Sheet = "none" | "send" | "picker" | "addFunds" | "close" | "addMargin" | "autoClose";

/** Last leverage per market, seeded from the demo account's open positions (SOL 5X, ETH 10X…). */
const OPENING_LEVERAGE: ReadonlyMap<string, number> = new Map(DEMO_POSITIONS.map((p) => [p.marketSymbol, p.leverage]));

let sequence = 0;
/** A fresh id and the time it was made, for rows and positions created in this visit. */
function stamp(prefix: string): { readonly id: string; readonly at: number } {
  sequence += 1;
  return { id: `${prefix}-${sequence}`, at: Date.now() };
}

const assetOf = (symbol: string) => symbol.replace(/-USD$/, "");
const sideWord = (direction: "long" | "short") => (direction === "long" ? "long" : "short");

export interface DemoRootProps {
  readonly sendOutcome: SendOutcome;
  readonly addFundsOutcome: AddFundsOutcome;
  readonly orderAnswer: VenueAnswer;
  readonly closeAnswer: WriteAnswer;
  readonly marginAnswer: WriteAnswer;
  readonly feed: FeedMode;
}

/**
 * The demo app once the notice is read: one account (available, positions, limit orders, history),
 * the screens and the sheets over them. Everything is simulated on the scripted prices.
 */
export function DemoRoot({ sendOutcome, addFundsOutcome, orderAnswer, closeAnswer, marginAnswer, feed }: DemoRootProps) {
  const [available, setAvailable] = useState<Decimal>(DEMO_AVAILABLE);
  const [positions, setPositions] = useState<readonly Position[]>(DEMO_POSITIONS);
  const [orders, setOrders] = useState<readonly LimitOrder[]>([]);
  const [history, setHistory] = useState<readonly HistoryEntry[]>(() => seededHistory(Date.now()));
  const [closed, setClosed] = useState<ReadonlyMap<string, ClosedSummary>>(new Map());
  const session = useDemoSession(available, positions, feed);
  const { markets, account, snapshots } = session;
  const [screen, setScreen] = useState<Screen>({ name: "home" });
  const [sheet, setSheet] = useState<Sheet>("none");
  const [recent, setRecent] = useState<readonly string[]>(["SOL-USD", "ETH-USD"]);
  const [lastOpened, setLastOpened] = useState<string | undefined>(undefined);
  // A forced review outcome (?send=, ?add=, ?order=, ?close=, ?margin=) applies to the first try of the visit only.
  const [forced, setForced] = useState({
    send: sendOutcome !== "sent",
    add: addFundsOutcome !== "added",
    order: orderAnswer !== "filled",
    close: closeAnswer !== "done",
    margin: marginAnswer !== "done",
  });
  const [lastLeverage, setLastLeverage] = useState<ReadonlyMap<string, number>>(OPENING_LEVERAGE);


  function record(entry: Omit<HistoryEntry, "id" | "at">) {
    const { id, at } = stamp("event");
    setHistory((current) => [{ ...entry, id, at }, ...current]);
  }

  function addPosition(preview: OrderPreview, title: string): string {
    const { id } = stamp("opened");
    setPositions((current) => [
      ...current,
      {
        id,
        marketSymbol: preview.marketSymbol,
        direction: preview.direction,
        leverage: preview.leverage,
        margin: preview.margin,
        size: preview.size,
        entryPrice: preview.entryPrice,
        autoClose: preview.autoClose,
      },
    ]);
    record({
      title,
      detail: `${preview.marketSymbol} ${leverage(preview.leverage)}`,
      value: dollars(preview.size),
      tone: "neutral",
      note: `Margin ${dollars(preview.margin)}`,
      asset: assetOf(preview.marketSymbol),
      cash: {
        title: `Opened ${assetOf(preview.marketSymbol)} ${sideWord(preview.direction)}`,
        detail: "Margin to position",
        value: cashAmount(preview.margin.negated()),
        note: "From available",
      },
    });
    return id;
  }

  // A limit order fills when the mark reaches its price: long at or below, short at or above. The margin
  // was reserved at placing; the fee is charged at the fill.
  useEffect(() => {
    const due = orders.filter((order) => {
      const mark = markets.get(order.preview.marketSymbol)?.price;
      if (!mark) return false;
      return order.preview.direction === "long"
        ? mark.lessThanOrEqualTo(order.preview.entryPrice)
        : mark.greaterThanOrEqualTo(order.preview.entryPrice);
    });
    if (due.length === 0) return;
    // The fill is an outside event (the scripted price), so state follows it here.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOrders((current) => current.filter((order) => !due.includes(order)));
    for (const order of due) {
      setAvailable((current) => current.minus(order.preview.fee));
      addPosition(order.preview, `Limit filled · ${sideWord(order.preview.direction)}`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [markets]);

  // Auto close and liquidation trigger on the mark (flows.md §3 and §6). A liquidation loses the
  // position's margin and nothing else; a triggered stop loss or take profit fills at its own price.
  useEffect(() => {
    if (session.feedError) return;
    const fired = positions.flatMap((position) => {
      if (session.isStale(position.marketSymbol)) return [];
      const mark = markets.get(position.marketSymbol)?.price;
      const trigger = mark ? checkTrigger(position, mark, DEMO_RULES) : undefined;
      return trigger ? [{ position, trigger }] : [];
    });
    if (fired.length === 0) return;
    const ids = new Set(fired.map((f) => f.position.id));
    // The trigger is an outside event (the scripted price), so state follows it here.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPositions((current) => current.filter((p) => !ids.has(p.id)));
    for (const { position, trigger } of fired) {
      const side = sideWord(position.direction);
      const detail = `${position.marketSymbol} ${leverage(position.leverage)}`;
      if (trigger.type === "liquidated") {
        setClosed((current) =>
          new Map(current).set(position.id, {
            marketSymbol: position.marketSymbol,
            direction: position.direction,
            kind: "liquidated",
            result: position.margin.negated(),
            returned: ZERO,
            price: trigger.price,
            margin: position.margin,
          }),
        );
        record({
          title: `Liquidated · ${side}`,
          detail,
          value: signedDollars(position.margin.negated()),
          tone: "loss",
          note: "Margin lost",
          asset: assetOf(position.marketSymbol),
        });
      } else {
        const { estimate } = trigger;
        setAvailable((current) => current.plus(estimate.returnedToAvailable));
        setClosed((current) =>
          new Map(current).set(position.id, {
            marketSymbol: position.marketSymbol,
            direction: position.direction,
            kind: trigger.type,
            result: estimate.netPnL,
            returned: estimate.returnedToAvailable,
            price: trigger.price,
            margin: position.margin,
          }),
        );
        record({
          title: `${trigger.type === "takeProfit" ? "Take profit" : "Stop loss"} · ${side}`,
          detail,
          value: signedDollars(estimate.netPnL),
          tone: estimate.netPnL.isNegative() ? "loss" : "gain",
          note: "After fees",
          asset: assetOf(position.marketSymbol),
          cash: { title: "Margin and result returned", detail, value: cashAmount(estimate.returnedToAvailable), note: "After fees" },
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [markets]);

  function go(next: Screen) {
    setScreen(next);
    window.scrollTo({ top: 0 });
  }

  function onTab(tab: Tab) {
    if (tab === "home") go({ name: "home" });
    if (tab === "markets") go({ name: "markets" });
    if (tab === "positions") go({ name: "positions" });
    if (tab === "wallet") go({ name: "wallet" });
  }

  function onHomeAction(action: HomeAction) {
    setSheet(action === "addFunds" ? "addFunds" : action === "send" ? "send" : "picker");
  }

  function pick(symbol: string) {
    setSheet("none");
    setRecent((current) => [symbol, ...current.filter((s) => s !== symbol)].slice(0, 2));
    go({ name: "ticket", symbol, direction: "long" });
  }

  function trade(symbol: string, direction: "long" | "short") {
    setRecent((current) => [symbol, ...current.filter((s) => s !== symbol)].slice(0, 2));
    go({ name: "ticket", symbol, direction });
  }

  /** A filled market order becomes a position; a placed limit reserves its margin until it fills or is cancelled. */
  function onOrderOpened(outcome: OrderOutcome) {
    const { preview } = outcome;
    if (outcome.type === "limitOrderPlaced") {
      setAvailable((current) => current.minus(preview.margin));
      const { id, at } = stamp("order");
      setOrders((current) => [...current, { id, preview, placedAt: at }]);
      record({
        title: `Limit ${sideWord(preview.direction)} placed`,
        detail: `${preview.marketSymbol} ${leverage(preview.leverage)}`,
        value: `At ${price(preview.entryPrice)}`,
        tone: "neutral",
        note: `Margin ${dollars(preview.margin)} reserved`,
        asset: assetOf(preview.marketSymbol),
        cash: {
          title: `Limit ${sideWord(preview.direction)} placed`,
          detail: preview.marketSymbol,
          value: cashAmount(preview.margin.negated()),
          note: "Reserved",
        },
      });
      setLastOpened(undefined);
      return;
    }
    setAvailable((current) => current.minus(preview.margin).minus(preview.fee));
    setLastOpened(addPosition(preview, `Opened ${sideWord(preview.direction)}`));
  }

  function cancelOrder(id: string) {
    const order = orders.find((o) => o.id === id);
    if (!order) return;
    setOrders((current) => current.filter((o) => o.id !== id));
    setAvailable((current) => current.plus(order.preview.margin));
    record({
      title: `Limit ${sideWord(order.preview.direction)} cancelled`,
      detail: `${order.preview.marketSymbol} ${leverage(order.preview.leverage)}`,
      value: `+${dollars(order.preview.margin)}`,
      tone: "neutral",
      note: "Margin back to available",
      asset: assetOf(order.preview.marketSymbol),
      cash: { title: "Limit cancelled", detail: order.preview.marketSymbol, value: cashAmount(order.preview.margin), note: "To available" },
    });
  }

  const detailId = screen.name === "position" ? screen.id : undefined;
  const detail = detailId ? snapshots.find((s) => s.position.id === detailId) : undefined;
  const detailMarket = detail ? markets.get(detail.position.marketSymbol) : undefined;

  function onClosed(estimate: CloseEstimate) {
    if (!detail) return;
    const { position } = detail;
    setSheet("none");
    setAvailable((current) => current.plus(estimate.returnedToAvailable));
    const all = estimate.share.greaterThanOrEqualTo(1);
    setPositions((current) =>
      all
        ? current.filter((p) => p.id !== position.id)
        : current.map((p) => (p.id === position.id ? { ...p, margin: estimate.remaining.margin, size: estimate.remaining.size } : p)),
    );
    if (all) {
      setClosed((current) =>
        new Map(current).set(position.id, {
          marketSymbol: position.marketSymbol,
          direction: position.direction,
          kind: "closed",
          result: estimate.netPnL,
          returned: estimate.returnedToAvailable,
          margin: position.margin,
        }),
      );
    }
    record({
      title: all ? `Closed ${sideWord(position.direction)}` : `Closed part · ${sideWord(position.direction)}`,
      detail: `${position.marketSymbol} ${leverage(position.leverage)}`,
      value: signedDollars(estimate.netPnL),
      tone: estimate.netPnL.isZero() ? "neutral" : estimate.netPnL.isPositive() ? "gain" : "loss",
      note: "After fees",
      asset: assetOf(position.marketSymbol),
      cash: {
        title: "Margin and result returned",
        detail: `${position.marketSymbol} ${leverage(position.leverage)}`,
        value: cashAmount(estimate.returnedToAvailable),
        note: "After fees",
      },
    });
  }

  function onMarginAdded(amount: Decimal) {
    if (!detail) return;
    const { position } = detail;
    setSheet("none");
    setAvailable((current) => current.minus(amount));
    setPositions((current) => current.map((p) => (p.id === position.id ? { ...p, margin: p.margin.plus(amount) } : p)));
    record({
      title: "Added margin",
      detail: `${position.marketSymbol} ${leverage(position.leverage)}`,
      value: dollars(amount),
      tone: "neutral",
      note: `Margin ${dollars(position.margin.plus(amount))}`,
      asset: assetOf(position.marketSymbol),
      cash: { title: "Added margin", detail: position.marketSymbol, value: cashAmount(amount.negated()), note: "From available" },
    });
  }

  function onPositionAutoClose(autoClose: AutoClose) {
    if (!detail) return;
    const id = detail.position.id;
    setSheet("none");
    setPositions((current) => current.map((p) => (p.id === id ? { ...p, autoClose } : p)));
  }

  const ticketMarket = screen.name === "ticket" ? markets.get(screen.symbol) : undefined;
  const closeSheet = () => setSheet("none");

  // Home's Danger line: the riskiest position in Danger, with Add margin straight onto it.
  const riskiest = sortedByRisk(snapshots)[0];
  const homeDanger =
    riskiest && riskiest.assessment.state === "danger"
      ? {
          text: `${assetOf(riskiest.position.marketSymbol)} ${riskPercent(riskiest.risk.distanceToLiquidation)} to liquidation`,
          onAddMargin: () => {
            go({ name: "position", id: riskiest.position.id });
            setSheet("addMargin");
          },
        }
      : undefined;

  let content;
  if (ticketMarket) {
    content = (
      <TicketScreen
        key={`${ticketMarket.symbol}-${screen.name === "ticket" ? screen.direction : "long"}`}
        market={ticketMarket}
        available={available}
        initialDirection={screen.name === "ticket" ? screen.direction : "long"}
        initialLeverage={rememberedLeverage(lastLeverage.get(ticketMarket.symbol), DEMO_RULES)}
        onBack={() => go({ name: "home" })}
        onAddFunds={() => setSheet("addFunds")}
        onLeverageChosen={(chosen) => setLastLeverage((current) => new Map(current).set(ticketMarket.symbol, chosen))}
        answer={forced.order ? orderAnswer : "filled"}
        onAnswered={() => setForced((f) => ({ ...f, order: false }))}
        onOpened={onOrderOpened}
        onDone={() => go({ name: "home" })}
        stale={session.isStale(ticketMarket.symbol)}
        onView={(outcome) =>
          outcome.type === "limitOrderPlaced" || !lastOpened
            ? go({ name: "positions", focus: "orders" })
            : go({ name: "position", id: lastOpened })
        }
      />
    );
  } else if (screen.name === "positions") {
    content = (
      <PositionsScreen
        snapshots={snapshots}
        account={account}
        orders={orders}
        history={history}
        now={session.now}
        onOpenPosition={(id) => go({ name: "position", id })}
        onCancelOrder={cancelOrder}
        onTab={onTab}
        onNewTrade={() => setSheet("picker")}
        stale={snapshots.some((s) => session.isStale(s.position.marketSymbol))}
      />
    );
  } else if (screen.name === "position") {
    const summary = closed.get(screen.id);
    const symbol = detail?.position.marketSymbol ?? summary?.marketSymbol;
    content = (
      <PositionDetail
        snapshot={detail}
        closed={summary}
        fundingRatePerHour={detailMarket?.stats.fundingRatePerHour}
        activity={history.filter((h) => symbol !== undefined && h.asset === assetOf(symbol)).slice(0, 4)}
        now={session.now}
        onBack={() => go({ name: "positions" })}
        onAddMargin={() => setSheet("addMargin")}
        onClose={() => setSheet("close")}
        onEditAutoClose={() => setSheet("autoClose")}
        onBrowseMarkets={() => go({ name: "markets" })}
        points={symbol ? (session.history.get(symbol) ?? []) : []}
        stale={symbol ? session.isStale(symbol) : false}
        lastUpdate={symbol ? session.lastUpdate.get(symbol) : undefined}
      />
    );
  } else if (screen.name === "markets") {
    content = (
      <MarketsScreen
        markets={markets}
        onOpenMarket={(symbol) => go({ name: "market", symbol, back: "markets" })}
        onTab={onTab}
        onNewTrade={() => setSheet("picker")}
        feedError={session.feedError}
        stale={!session.feedError && [...markets.keys()].some((symbol) => session.isStale(symbol))}
        onRetry={session.retry}
        now={session.now}
      />
    );
  } else if (screen.name === "market" && markets.get(screen.symbol)) {
    const market = markets.get(screen.symbol);
    content = market ? (
      <MarketDetail
        market={market}
        high24h={market.symbol === "SOL-USD" ? DEMO_SOL_STATS.high24h : undefined}
        positions={snapshots.filter((s) => s.position.marketSymbol === market.symbol)}
        available={available}
        activity={history.filter((h) => h.asset === market.baseAsset).slice(0, 3)}
        now={session.now}
        onBack={() => go({ name: screen.back })}
        onOpenPosition={(id) => go({ name: "position", id })}
        onTrade={(direction) => trade(market.symbol, direction)}
        points={session.history.get(market.symbol) ?? []}
        stale={session.isStale(market.symbol)}
        lastUpdate={session.lastUpdate.get(market.symbol)}
      />
    ) : null;
  } else if (screen.name === "wallet") {
    content = (
      <WalletScreen
        account={account}
        history={history}
        now={session.now}
        onAddFunds={() => setSheet("addFunds")}
        onSend={() => setSheet("send")}
        onTab={onTab}
        onNewTrade={() => setSheet("picker")}
      />
    );
  } else {
    content = (
      <HomeScreen
        markets={markets}
        account={account}
        onAction={onHomeAction}
        onTab={onTab}
        onOpenMarket={(symbol) => go({ name: "market", symbol, back: "home" })}
        danger={homeDanger}
      />
    );
  }

  // Bring the Orders section into view when a result asks for it.
  useEffect(() => {
    if (screen.name === "positions" && screen.focus === "orders") document.getElementById("orders")?.scrollIntoView();
  }, [screen]);

  return (
    <>
      {content}
      <SendSheet
        open={sheet === "send"}
        available={available}
        outcome={forced.send ? sendOutcome : "sent"}
        onNotSent={() => setForced((f) => ({ ...f, send: false }))}
        onClose={closeSheet}
        onSent={(total, address) => {
          setAvailable((current) => current.minus(total));
          const value = cashAmount(total.negated());
          const detail = `To ${shortAddress(address)}`;
          record({
            title: "Sent USDC",
            detail,
            value,
            tone: "neutral",
            note: "Fee included",
            cash: { title: "Sent USDC", detail, value, note: "Fee included" },
          });
        }}
      />
      <MarketPicker open={sheet === "picker"} markets={markets} recent={recent} onPick={pick} onClose={closeSheet} />
      <AddFundsSheet
        open={sheet === "addFunds"}
        available={available}
        outcome={forced.add ? addFundsOutcome : "added"}
        onFailed={() => setForced((f) => ({ ...f, add: false }))}
        onAdded={(amount) => {
          setAvailable((current) => current.plus(amount));
          const value = cashAmount(amount);
          record({
            title: "Add funds",
            detail: "USDC",
            value,
            tone: "neutral",
            note: "To available",
            cash: { title: "Add funds", detail: "USDC", value, note: "To available" },
          });
        }}
        onClose={closeSheet}
      />
      {detail ? (
        <>
          <CloseSheet
            open={sheet === "close"}
            snapshot={detail}
            base={assetOf(detail.position.marketSymbol)}
            rules={DEMO_RULES}
            answer={forced.close ? closeAnswer : "done"}
            onAnswered={() => setForced((f) => ({ ...f, close: false }))}
            onClosed={onClosed}
            onClose={closeSheet}
          />
          <AddMarginSheet
            open={sheet === "addMargin"}
            snapshot={detail}
            available={available}
            rules={DEMO_RULES}
            answer={forced.margin ? marginAnswer : "done"}
            onAnswered={() => setForced((f) => ({ ...f, margin: false }))}
            onAdded={onMarginAdded}
            onClose={closeSheet}
          />
          <AutoCloseSheet
            open={sheet === "autoClose"}
            isLimit={false}
            current={detail.position.autoClose}
            basis={{
              direction: detail.position.direction,
              referencePrice: detail.markPrice,
              leverage: detail.position.leverage,
              liquidationPrice: detail.liquidationPrice,
              size: detail.position.size,
              entryPrice: detail.position.entryPrice,
            }}
            onSet={onPositionAutoClose}
            onClose={closeSheet}
          />
        </>
      ) : null}
    </>
  );
}
