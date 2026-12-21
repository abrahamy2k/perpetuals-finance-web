"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AddFundsOutcome } from "@/core/addFunds";
import type { Decimal } from "@/core/decimal";
import { cents } from "@/core/decimal";
import type { DemoAccount } from "@/core/account";
import { addMarginTo, applyMarks, cancelLimit, closePosition, credit, debit, openPosition, placeLimit, reservedForOrders, setAutoClose } from "@/core/account";
import { DEMO_AVAILABLE, DEMO_POSITIONS, DEMO_RULES, DEMO_SOL_STATS } from "@/core/demoData";
import { dollars, effectiveLeverage, leverage, riskPercent, signedDollars } from "@/core/format";
import { sortedByRisk } from "@/core/risk";
import type { HistoryEntry } from "@/core/history";
import { activityFor, cashAmount, newestFirst, seededAt, seededHistory } from "@/core/history";
import type { ConfirmationKind } from "@/core/copy";
import { confirmationBanner } from "@/core/copy";
import type { VenueAnswer, WriteAnswer } from "@/core/orderAnswer";
import type { OrderOutcome } from "@/core/orderFlow";
import type { CloseEstimate } from "@/core/position";
import type { SendOutcome } from "@/core/send";
import { shortAddress } from "@/core/send";
import type { OrderPreview } from "@/core/ticket";
import { rememberedLeverage } from "@/core/ticket";
import type { AutoClose, Position } from "@/core/types";
import { AddFundsSheet } from "./AddFundsSheet";
import type { Confirmation } from "./ConfirmationBanner";
import { ConfirmationBanner } from "./ConfirmationBanner";
import { AddMarginSheet } from "./AddMarginSheet";
import { AutoCloseSheet } from "./AutoCloseSheet";
import { CloseSheet } from "./CloseSheet";
import type { Tab } from "./Dock";
import type { HomeAction, HomeRiskLine } from "./HomeScreen";
import { HomeScreen } from "./HomeScreen";
import { MarketDetail } from "./MarketDetail";
import { MarketPicker } from "./MarketPicker";
import { MarketsScreen } from "./MarketsScreen";
import type { ClosedSummary } from "./PositionDetail";
import { PositionDetail } from "./PositionDetail";
import { PositionsScreen } from "./PositionsScreen";
import { SendSheet } from "./SendSheet";
import { TicketScreen } from "./TicketScreen";
import type { FeedMode, ScriptedMove } from "./feedMode";
import { useDemoSession } from "./useDemoSession";
import { WalletScreen } from "./WalletScreen";

type Screen =
  | { readonly name: "home" }
  | { readonly name: "positions"; readonly focus?: "orders" }
  | { readonly name: "position"; readonly id: string; readonly from: Origin }
  | { readonly name: "ticket"; readonly symbol: string; readonly direction: "long" | "short" }
  | { readonly name: "markets" }
  | { readonly name: "market"; readonly symbol: string; readonly back: "home" | "markets" }
  | { readonly name: "wallet" };

/** Where P2 was opened from: Back returns there (flows.md §2 Back rule, v2.4). */
type Origin =
  | { readonly name: "home" }
  | { readonly name: "positions" }
  | { readonly name: "market"; readonly symbol: string; readonly back: "home" | "markets" };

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

const HOUR = 3_600_000;
function seededOpenedAt(now: number): ReadonlyMap<string, number> {
  return new Map([
    ["demo-sol-long", seededAt("h-sol", now)],
    ["demo-eth-short", seededAt("h-eth", now)],
    ["demo-doge-long", now - 72 * HOUR],
  ]);
}
const sideWord = (direction: "long" | "short") => (direction === "long" ? "long" : "short");
/** The leverage an open position shows: size over the margin in it now (flows.md §7). */
const shownLeverage = (position: Position) => effectiveLeverage(position.size.dividedBy(position.margin));

export interface DemoRootProps {
  readonly sendOutcome: SendOutcome;
  readonly addFundsOutcome: AddFundsOutcome;
  readonly orderAnswer: VenueAnswer;
  readonly closeAnswer: WriteAnswer;
  readonly marginAnswer: WriteAnswer;
  readonly feed: FeedMode;
  readonly move?: ScriptedMove | undefined;
}

/**
 * The demo app once the notice is read: one account (available, positions, limit orders, history),
 * the screens and the sheets over them. Everything is simulated on the scripted prices.
 */
export function DemoRoot({ sendOutcome, addFundsOutcome, orderAnswer, closeAnswer, marginAnswer, feed, move }: DemoRootProps) {
  // The account (available, positions, resting limits) changes only through the core (src/core/account.ts).
  const [demo, setDemo] = useState<DemoAccount>({ available: DEMO_AVAILABLE, positions: DEMO_POSITIONS, orders: [] });
  const { available, positions, orders } = demo;
  const [history, setHistory] = useState<readonly HistoryEntry[]>(() => seededHistory(Date.now()));
  // When each open position opened: the seeded ones match their history rows (flows.md §7).
  const [openedAt, setOpenedAt] = useState<ReadonlyMap<string, number>>(() => seededOpenedAt(Date.now()));
  const [closed, setClosed] = useState<ReadonlyMap<string, ClosedSummary>>(new Map());
  const reserved = useMemo(() => reservedForOrders(demo), [demo]);
  const session = useDemoSession(available, positions, feed, move, reserved);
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
  // One confirmation at a time, after a confirmed write that closes its sheet with no result screen.
  const [confirmation, setConfirmation] = useState<Confirmation | undefined>(undefined);
  const confirm = (kind: ConfirmationKind) => setConfirmation((current) => ({ text: confirmationBanner(kind), key: (current?.key ?? 0) + 1 }));
  const clearConfirmation = useCallback(() => setConfirmation(undefined), []);

  /** Events are kept in the order they happen; every list shows them newest first through the core (N5). */
  function record(entry: Omit<HistoryEntry, "id" | "at">) {
    const { id, at } = stamp("event");
    setHistory((current) => [...current, { ...entry, id, at }]);
  }
  const activity = useMemo(() => newestFirst(history), [history]);
  // Home's scroll when a person left it for P2, so Back lands where they were.
  const homeScroll = useRef(0);
  const restoreScroll = useRef<number | undefined>(undefined);

  function recordOpened(preview: OrderPreview, title: string, positionId: string) {
    record({
      positionId,
      title,
      detail: `${preview.marketSymbol} ${leverage(preview.leverage)}`,
      value: dollars(preview.size),
      tone: "neutral",
      note: `Margin ${dollars(preview.margin)}`,
      asset: assetOf(preview.marketSymbol),
      cash: {
        title: `Opened ${assetOf(preview.marketSymbol)} ${sideWord(preview.direction)}`,
        detail: `${preview.marketSymbol} ${leverage(preview.leverage)}`,
        value: cashAmount(preview.margin.negated()),
        note: "From available",
      },
    });
  }

  // New marks: limits fill (fee charged then) and positions trigger (liquidation, then stop loss and take
  // profit), all in the core. A Stale market is skipped: nothing fills or triggers on an old price.
  useEffect(() => {
    if (session.feedError) return;
    const marks = new Map([...markets.values()].filter((m) => !session.isStale(m.symbol)).map((m) => [m.symbol, m.price] as const));
    const { account: next, events } = applyMarks(demo, marks, DEMO_RULES, () => stamp("opened").id);
    if (events.filled.length === 0 && events.endings.length === 0) return;
    // The fill or trigger is an outside event (the scripted price), so state follows it here.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDemo(next);
    for (const { order, positionId } of events.filled) {
      recordOpened(order.preview, `Limit filled · ${sideWord(order.preview.direction)}`, positionId);
      setOpenedAt((current) => new Map(current).set(positionId, Date.now()));
    }
    for (const ending of events.endings) {
      const { position } = ending;
      const side = sideWord(position.direction);
      const detail = `${position.marketSymbol} ${shownLeverage(position)}`;
      setClosed((current) =>
        new Map(current).set(position.id, {
          marketSymbol: position.marketSymbol,
          direction: position.direction,
          kind: ending.kind,
          result: ending.result,
          returned: ending.returned,
          price: ending.price,
          margin: position.margin,
        }),
      );
      if (ending.kind === "liquidated") {
        record({
          positionId: position.id,
          title: `Liquidated · ${side}`,
          detail,
          value: signedDollars(ending.result),
          tone: "loss",
          note: "Margin lost",
          asset: assetOf(position.marketSymbol),
        });
      } else {
        record({
          positionId: position.id,
          title: `${ending.kind === "takeProfit" ? "Take profit" : "Stop loss"} · ${side}`,
          detail,
          value: signedDollars(ending.result),
          tone: ending.result.isNegative() ? "loss" : "gain",
          note: "After fees",
          asset: assetOf(position.marketSymbol),
          cash: { title: "Margin and result returned", detail, value: cashAmount(ending.returned), note: "After fees" },
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [markets]);

  function go(next: Screen) {
    setScreen(next);
    setConfirmation(undefined);
    window.scrollTo({ top: 0 });
  }

  /** Back from P2: to the screen it was opened from; Home keeps its scroll. */
  function back(from: Origin) {
    if (from.name === "home") {
      restoreScroll.current = homeScroll.current;
      go({ name: "home" });
      return;
    }
    go(from);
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

  /** A filled market order becomes a position; a placed limit reserves its margin until it fills or is cancelled. A reserve never leaves the account, so Wallet shows it as "Reserved for orders", not as a transfer. */
  function onOrderOpened(outcome: OrderOutcome) {
    const { preview } = outcome;
    if (outcome.type === "limitOrderPlaced") {
      setDemo((current) => placeLimit(current, preview, stamp("order").id));
      record({
        title: `Limit ${sideWord(preview.direction)} placed`,
        detail: `${preview.marketSymbol} ${leverage(preview.leverage)}`,
        value: dollars(preview.margin),
        tone: "neutral",
        note: "Reserved",
        asset: assetOf(preview.marketSymbol),
      });
      setLastOpened(undefined);
      return;
    }
    const { id } = stamp("opened");
    setDemo((current) => openPosition(current, preview, id));
    setOpenedAt((current) => new Map(current).set(id, Date.now()));
    recordOpened(preview, `Opened ${sideWord(preview.direction)}`, id);
    setLastOpened(id);
  }

  function cancelOrder(id: string) {
    const order = orders.find((o) => o.id === id);
    if (!order) return;
    setDemo((current) => cancelLimit(current, id));
    confirm({ type: "orderCancelled", amount: order.preview.margin });
    const what = `${order.preview.marketSymbol} ${leverage(order.preview.leverage)}`;
    const title = `Limit ${sideWord(order.preview.direction)} cancelled`;
    record({
      title,
      detail: what,
      value: cashAmount(order.preview.margin),
      tone: "neutral",
      note: "To available",
      asset: assetOf(order.preview.marketSymbol),
    });
  }

  const detailId = screen.name === "position" ? screen.id : undefined;
  const detail = detailId ? snapshots.find((s) => s.position.id === detailId) : undefined;
  const detailMarket = detail ? markets.get(detail.position.marketSymbol) : undefined;

  function onClosed(sheetEstimate: CloseEstimate) {
    if (!detail) return;
    const { position } = detail;
    setSheet("none");
    const done = closePosition(demo, position.id, sheetEstimate.share, detail.markPrice, DEMO_RULES);
    if (!done) return;
    const { estimate, ending } = done;
    setDemo(done.account);
    const all = ending !== undefined;
    if (ending) {
      setClosed((current) =>
        new Map(current).set(position.id, {
          marketSymbol: position.marketSymbol,
          direction: position.direction,
          kind: "closed",
          result: ending.result,
          returned: ending.returned,
          margin: position.margin,
        }),
      );
    }
    const returned = cents(position.margin.times(estimate.share).plus(estimate.netPnL));
    if (!all) confirm({ type: "closedPart", share: estimate.share, returned });
    record({
      positionId: position.id,
      title: all ? `Closed ${sideWord(position.direction)}` : `Closed part · ${sideWord(position.direction)}`,
      detail: `${position.marketSymbol} ${shownLeverage(position)}`,
      value: signedDollars(cents(estimate.netPnL)),
      tone: estimate.netPnL.isZero() ? "neutral" : estimate.netPnL.isPositive() ? "gain" : "loss",
      note: "After fees",
      asset: assetOf(position.marketSymbol),
      cash: {
        title: "Margin and result returned",
        detail: `${position.marketSymbol} ${shownLeverage(position)}`,
        value: cashAmount(returned),
        note: "After fees",
      },
    });
  }

  function onMarginAdded(amount: Decimal) {
    if (!detail) return;
    const { position } = detail;
    // The sheet stays open on its result; Done closes it.
    setDemo((current) => addMarginTo(current, position.id, amount));
    const after = { ...position, margin: position.margin.plus(amount) };
    // Detail is "{market} {leverage} · {time}" only (flows.md §7 v2.3); the leverage now is the effective one.
    const what = `${position.marketSymbol} ${shownLeverage(after)}`;
    record({
      positionId: position.id,
      title: "Margin added",
      detail: what,
      value: cashAmount(amount.negated()),
      tone: "neutral",
      note: `Margin ${dollars(after.margin)}`,
      asset: assetOf(position.marketSymbol),
      cash: { title: "Margin added", detail: what, value: cashAmount(amount.negated()), note: "From available" },
    });
  }

  function onPositionAutoClose(autoClose: AutoClose) {
    if (!detail) return;
    const id = detail.position.id;
    setSheet("none");
    setDemo((current) => setAutoClose(current, id, autoClose));
    confirm({ type: autoClose.takeProfit === undefined && autoClose.stopLoss === undefined ? "autoCloseRemoved" : "autoCloseSet" });
  }

  const ticketMarket = screen.name === "ticket" ? markets.get(screen.symbol) : undefined;
  // Open positions per market and side, for the count in the second position notice (flows.md §5 J).
  const openSides = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of positions) counts.set(`${p.marketSymbol}:${p.direction}`, (counts.get(`${p.marketSymbol}:${p.direction}`) ?? 0) + 1);
    return counts;
  }, [positions]);
  const closeSheet = () => setSheet("none");

  // Home's one risk line: the riskiest position in Danger (Add margin straight onto it) or in Caution
  // (grey, View opens it). Danger wins; nothing in Safe (flows.md §2, Abraham 21 Dec 2026).
  const riskiest = sortedByRisk(snapshots)[0];
  const riskState = riskiest?.assessment.state;
  const homeRisk: HomeRiskLine | undefined =
    riskiest && (riskState === "danger" || riskState === "caution")
      ? {
          state: riskState,
          ticker: assetOf(riskiest.position.marketSymbol),
          distance: riskPercent(riskiest.risk.distanceToLiquidation),
          onAction: () => {
            homeScroll.current = window.scrollY;
            go({ name: "position", id: riskiest.position.id, from: { name: "home" } });
            if (riskState === "danger") setSheet("addMargin");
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
        openSides={openSides}
        onView={(outcome) =>
          outcome.type === "limitOrderPlaced" || !lastOpened
            ? go({ name: "positions", focus: "orders" })
            : go({ name: "position", id: lastOpened, from: { name: "positions" } })
        }
      />
    );
  } else if (screen.name === "positions") {
    content = (
      <PositionsScreen
        snapshots={snapshots}
        account={account}
        orders={orders}
        history={activity}
        now={session.now}
        onOpenPosition={(id) => go({ name: "position", id, from: { name: "positions" } })}
        onCancelOrder={cancelOrder}
        onTab={onTab}
        onNewTrade={() => setSheet("picker")}
        stale={snapshots.some((s) => session.isStale(s.position.marketSymbol))}
        openedAt={openedAt}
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
        activity={activityFor(history, screen.id).slice(0, 4)}
        now={session.now}
        onBack={() => back(screen.from)}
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
        activity={activity.filter((h) => h.asset === market.baseAsset).slice(0, 3)}
        now={session.now}
        onBack={() => go({ name: screen.back })}
        onOpenPosition={(id) => go({ name: "position", id, from: { name: "market", symbol: market.symbol, back: screen.back } })}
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
        history={activity}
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
        risk={homeRisk}
      />
    );
  }

  // Bring the Orders section into view when a result asks for it; Home comes back at its scroll.
  useEffect(() => {
    if (screen.name === "positions" && screen.focus === "orders") document.getElementById("orders")?.scrollIntoView();
    if (screen.name === "home" && restoreScroll.current !== undefined) {
      window.scrollTo({ top: restoreScroll.current });
      restoreScroll.current = undefined;
    }
  }, [screen]);

  return (
    <>
      {content}
      <ConfirmationBanner confirmation={confirmation} onDone={clearConfirmation} />
      <SendSheet
        open={sheet === "send"}
        available={available}
        outcome={forced.send ? sendOutcome : "sent"}
        onNotSent={() => setForced((f) => ({ ...f, send: false }))}
        stale={session.feedError || [...markets.keys()].some((symbol) => session.isStale(symbol))}
        onClose={closeSheet}
        onSent={(total, address) => {
          setDemo((current) => debit(current, total));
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
          setDemo((current) => credit(current, amount));
          confirm({ type: "fundsAdded", amount });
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
            stale={session.isStale(detail.position.marketSymbol)}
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
            stale={session.isStale(detail.position.marketSymbol)}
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
              margin: detail.position.margin,
            }}
            onSet={onPositionAutoClose}
            stale={session.isStale(detail.position.marketSymbol)}
            onClose={closeSheet}
          />
        </>
      ) : null}
    </>
  );
}
