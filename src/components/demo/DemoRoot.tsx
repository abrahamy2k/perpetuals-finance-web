"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { AddFundsOutcome } from "@/core/addFunds";
import type { Decimal } from "@/core/decimal";
import { ZERO, cents } from "@/core/decimal";
import type { DemoAccount } from "@/core/account";
import type { Ending } from "@/core/account";
import { addMarginTo, applyMarks, cancelLimit, closePosition, credit, debit, liquidateAt, openPosition, placeLimit, reservedForOrders, setAutoClose } from "@/core/account";
import { DEMO_AVAILABLE, DEMO_POSITIONS } from "@/core/demoData";
import { dollars, effectiveLeverage, leverage, liquidationPrice, riskPercent, signedDollars } from "@/core/format";
import { sortedByRisk } from "@/core/risk";
import type { HistoryEntry } from "@/core/history";
import { activityFor, cashAmount, newestFirst, seededHistory, seededOpenedAt } from "@/core/history";
import type { ConfirmationKind } from "@/core/copy";
import { confirmationBanner, dayMoveLabel, limitFeeUnpaidText, limitFilledText } from "@/core/copy";
import type { VenueAnswer, WriteAnswer } from "@/core/orderAnswer";
import type { OrderOutcome } from "@/core/orderFlow";
import type { CloseEstimate, PositionSnapshot } from "@/core/position";
import type { SendOutcome } from "@/core/send";
import { shortAddress } from "@/core/send";
import type { OrderPreview } from "@/core/ticket";
import { rememberedLeverageUnder, savedMarkets } from "@/core/live";
import type { RulesFor } from "@/core/rulesByMarket";
import { seededAccount } from "@/core/seed";
import type { AutoClose, Position } from "@/core/types";
import { AddFundsSheet } from "./AddFundsSheet";
import type { Confirmation } from "./ConfirmationBanner";
import { ConfirmationBanner } from "./ConfirmationBanner";
import { AddMarginSheet } from "./AddMarginSheet";
import { AutoCloseSheet } from "./AutoCloseSheet";
import { CloseSheet } from "./CloseSheet";
import type { Tab } from "./Dock";
import type { HomeLine } from "./HomeScreen";
import { HomeScreen } from "./HomeScreen";
import { MarketDetail } from "./MarketDetail";
import { MarketPicker } from "./MarketPicker";
import { MarketsScreen } from "./MarketsScreen";
import type { ClosedSummary } from "./endings";
import { PositionDetail } from "./PositionDetail";
import { PositionsScreen } from "./PositionsScreen";
import { SendSheet } from "./SendSheet";
import { TicketScreen } from "./TicketScreen";
import type { FeedMode, PendingResolve, ScriptedMove } from "./feedMode";
import type { PendingOutcome, PendingRequest, PendingWrite, ResolutionReport } from "@/core/pending";
import { heldWhileChecking, holdPending, markStillChecking, resolutionReport, resolvePending, subjectDetail } from "@/core/pending";
import type { AwayEvent, HomeAction } from "@/core/home";
import { awayBanner, awayCardText, awayEventFrom, awayHomeLine, homeDelayed, homeSlot } from "@/core/home";
import { cautionThreshold } from "@/core/copy";
import { NoticeOver } from "./NoticeOver";
import { frontSheet, isQuiet, subscribeSheets } from "./sheetStack";
import { HiddenContext } from "./HiddenAmounts";
import type { FeedStatus } from "./StaleNote";
import { lastUpdatedText } from "./StaleNote";
import { createPortal } from "react-dom";
import type { PriceSource } from "@/core/contextPanel";
import { contextReading } from "@/core/contextPanel";
import { ContextPanel } from "./ContextPanel";
import { scrollPosition, scrollToPosition } from "./frame";
import { travel } from "./motion";
import type { CashRow } from "@/core/ledger";
import { closeCash, closedRow, limitCancelledRow, limitFilledRow, limitPlacedRow, marginAddedRow, openedRow, rewardRow } from "@/core/ledger";
import { rewardCards, rewardFor } from "@/core/rewards";
import { accountSummary, closeEstimate, snapshot } from "@/core/position";
import type { LiveFeed } from "./liveFeed";
import type { PriceFeed, ScriptedSource } from "./useFeed";
import type { Screen } from "./screens";
import { HOME, depthOf, plain, stepsBack } from "./screens";
import { useBrowserBack } from "./useBrowserBack";
import { useLiveFeed, useScriptedFeed } from "./useFeed";
import { useScreenFocus } from "./useScreenFocus";
import { WalletScreen } from "./WalletScreen";

type Sheet = "none" | "send" | "picker" | "addFunds" | "close" | "addMargin" | "autoClose";

/** Something that happened on its own. `ended`: the position whose end it tells. */
interface News extends Confirmation {
  readonly ended?: string | undefined;
}

let sequence = 0;
/** A fresh id and the time it was made, for rows and positions created in this visit. */
function stamp(prefix: string): { readonly id: string; readonly at: number } {
  sequence += 1;
  return { id: `${prefix}-${sequence}`, at: Date.now() };
}

const assetOf = (symbol: string) => symbol.replace(/-USD$/, "");

const sideWord = (direction: "long" | "short") => (direction === "long" ? "long" : "short");
/** A core cash row as Wallet shows it. */
const walletRow = (row: CashRow, detail: string) => ({ title: row.title, detail, value: cashAmount(row.amount), note: row.note });
/** The leverage an open position shows: size over the margin in it now. */
const shownLeverage = (position: Position) => effectiveLeverage(position.size.dividedBy(position.margin));

/** How the writes of a visit answer, and where it is shown: the same on any prices. */
export interface VisitProps {
  readonly sendOutcome: SendOutcome;
  readonly addFundsOutcome: AddFundsOutcome;
  readonly orderAnswer: VenueAnswer;
  readonly closeAnswer: WriteAnswer;
  readonly marginAnswer: WriteAnswer;
  /** How an unknown write clears in the demo, and when. */
  readonly resolve?: PendingResolve | undefined;
  readonly resolveAfterMs?: number | undefined;
  /** Endings from the first scripted move count as while the app was closed (review fixture `while-away`). */
  readonly whileAway?: boolean | undefined;
  /** At 1100 px and wider, where the context panel goes. */
  readonly contextSlot?: HTMLElement | null | undefined;
}

export interface DemoRootProps extends VisitProps {
  readonly feed: FeedMode;
  readonly move?: ScriptedMove | undefined;
  readonly source?: ScriptedSource | undefined;
}

/**
 * What each source starts from. The table's account is the one its tests know, figure by figure. A scripted move is
 * there to show a position at risk, so it starts from the one in Caution.
 */
function startingAccount(source: ScriptedSource, moves: boolean): DemoAccount {
  const table: DemoAccount = { available: DEMO_AVAILABLE, positions: DEMO_POSITIONS, orders: [] };
  if (source === "table") return table;
  const markets = new Map(savedMarkets().map((market) => [market.symbol, market] as const));
  const account = seededAccount((symbol) => markets.get(symbol), moves ? "caution" : "calm");
  if (!account) throw new Error("The saved prices hold the three example markets");
  return account;
}

/** The demo on scripted prices: the saved ones of the venue, or the fixed table of the tests. */
export function DemoRoot({ feed, move, source = "table", ...visit }: DemoRootProps) {
  const session = useScriptedFeed(source, feed, move);
  const [start] = useState(() => startingAccount(source, move !== undefined));
  return <DemoScreens session={session} start={start} source={source} {...visit} />;
}

/** The demo on live prices, once they have started; `start` is the account placed around them. */
export function LiveRoot({ feed, start, ...visit }: VisitProps & { readonly feed: LiveFeed; readonly start: DemoAccount }) {
  const session = useLiveFeed(feed);
  return <DemoScreens session={session} start={start} source="live" {...visit} />;
}

/** Still checking, in the demo, for a write that never clears (`resolve=stuck`). */
const STILL_CHECKING_MS = 20_000;

/**
 * The demo app, under the splash and after it: one account (available, positions, limit orders, history),
 * the screens and the sheets over them. Money, orders and positions are simulated on the prices of `session`.
 */
function DemoScreens({
  session,
  start,
  source,
  sendOutcome,
  addFundsOutcome,
  orderAnswer,
  closeAnswer,
  marginAnswer,
  resolve = "filled",
  resolveAfterMs = 12_000,
  whileAway = false,
  contextSlot,
}: VisitProps & { readonly session: PriceFeed; readonly start: DemoAccount; readonly source: PriceSource }) {
  const { markets } = session;
  // Every value of the account is worked out with the rules of its own market.
  const rulesFor: RulesFor = (symbol) => {
    const market = markets.get(symbol);
    if (!market) throw new Error(`No rules for ${symbol}`);
    return market.rules;
  };
  const dayMoveOf = (symbol: string) => {
    const market = markets.get(symbol);
    return market ? dayMoveLabel(market.baseAsset, market.change24h) : undefined;
  };
  // The While you were away card: what ended while the app was closed.
  const [awayCard, setAwayCard] = useState<readonly AwayEvent[]>([]);
  const closedApp = useRef(whileAway);
  // The account (available, positions, resting limits) changes only through the core (src/core/account.ts).
  const [demo, setDemo] = useState<DemoAccount>(start);
  const { available, positions, orders } = demo;
  const [history, setHistory] = useState<readonly HistoryEntry[]>(() => seededHistory(Date.now(), rulesFor("SOL-USD")));
  // When each open position opened: the seeded ones match their history rows.
  const [openedAt, setOpenedAt] = useState<ReadonlyMap<string, number>>(() => seededOpenedAt(Date.now()));
  const [closed, setClosed] = useState<ReadonlyMap<string, ClosedSummary>>(new Map());
  const reserved = useMemo(() => reservedForOrders(demo), [demo]);
  const held = useMemo(() => heldWhileChecking(demo), [demo]);
  const pending = demo.pending ?? [];
  const snapshots = useMemo(
    () =>
      positions.flatMap((position) => {
        const market = markets.get(position.marketSymbol);
        return market === undefined ? [] : [snapshot(position, market.price, market.rules)];
      }),
    [markets, positions],
  );
  const account = useMemo(() => accountSummary(available, snapshots, reserved, held), [available, snapshots, reserved, held]);
  const [screen, setScreen] = useState<Screen>({ name: "home" });
  const [sheet, setSheet] = useState<Sheet>("none");
  const [hidden, setHidden] = useState(false);
  const hiding = useMemo(() => ({ hidden, toggle: () => setHidden((value) => !value) }), [hidden]);
  /** The last reading of the position the person closed in full just now, while its end is on screen. */
  const [ending, setEnding] = useState<PositionSnapshot | undefined>(undefined);
  const [recent, setRecent] = useState<readonly string[]>(["SOL-USD", "ETH-USD"]);
  const [lastOpened, setLastOpened] = useState<string | undefined>(undefined);
  // A forced review outcome (?send=, ?add=, ?order=, ?close=, ?margin=) applies to the first try of the visit only.
  const [forced, setForced] = useState({
    send: sendOutcome !== "sent",
    add: addFundsOutcome !== "added",
    order: orderAnswer !== "filled",
    // The first cancel has a try of its own, since an order had to be placed before it.
    cancel: orderAnswer === "unknown",
    close: closeAnswer !== "done",
    margin: marginAnswer !== "done",
  });
  const [lastLeverage, setLastLeverage] = useState<ReadonlyMap<string, number>>(() => new Map(start.positions.map((p) => [p.marketSymbol, p.leverage] as const)));
  // One confirmation at a time, after a confirmed write that closes its sheet with no result screen.
  const [confirmation, setConfirmation] = useState<Confirmation | undefined>(undefined);
  const bannerKey = useRef(0);
  const nextKey = () => {
    bannerKey.current += 1;
    return bannerKey.current;
  };
  const announce = (text: string, tone?: Confirmation["tone"]) => setConfirmation({ text, tone, key: nextKey() });
  const confirm = (kind: ConfirmationKind) => announce(confirmationBanner(kind));
  // What happened without the person asking just now: a limit settled, a position ended. Each holds the bottom slot
  // until it is tapped or dismissed, the others wait behind it in order, and a confirmation behind them all.
  const [news, setNews] = useState<readonly News[]>([]);
  const tell = (item: Omit<News, "key">) => {
    const key = nextKey();
    setNews((current) => [...current, { ...item, key }]);
  };
  // News goes from the foot of the screen to the top of a sheet and back, and is said aloud only the first time.
  const said = useRef(new Set<number>());
  const sayOnce = useCallback((key: number) => {
    if (said.current.has(key)) return false;
    said.current.add(key);
    return true;
  }, []);
  const [awayEvents, setAwayEvents] = useState<readonly AwayEvent[]>([]);
  /** The sheet in front, and whether news has to wait for what it is doing. */
  const front = useSyncExternalStore(subscribeSheets, frontSheet, () => undefined);
  const quiet = useSyncExternalStore(subscribeSheets, isQuiet, () => false);
  /** The banner with this key has left: the next one takes the slot. */
  const clearBanner = useCallback((key: number) => {
    setNews((current) => current.filter((item) => item.key !== key));
    setConfirmation((current) => (current?.key === key ? undefined : current));
  }, []);

  // The account as of the last change, before React has drawn it: two changes in one frame build on each other.
  const demoRef = useRef(demo);
  /** The one way the account changes: always from the latest one, never from the one a screen was drawn with. */
  function change(next: (current: DemoAccount) => DemoAccount): DemoAccount {
    demoRef.current = next(demoRef.current);
    setDemo(demoRef.current);
    return demoRef.current;
  }
  // Pending writes: what each became, and the one an open Review is showing.
  const [resolutions, setResolutions] = useState<ReadonlyMap<string, PendingOutcome | "stillChecking">>(new Map());
  const reviewPending = useRef<string | undefined>(undefined);
  /** The position whose opening is on screen as a result. */
  const resultOf = useRef<string | undefined>(undefined);
  /** The write whose sheet is still open with no answer, and how that sheet closes. */
  const waiting = useRef<{ readonly id: string; readonly close: () => void } | undefined>(undefined);
  const settleRef = useRef<(id: string, outcome: PendingOutcome) => void>(() => undefined);
  const openEndedRef = useRef<(events: readonly AwayEvent[]) => void>(() => undefined);
  const orderSettledRef = useRef<(orderId: string, positionId: string | undefined) => void>(() => undefined);
  const openFilledRef = useRef<(positionId: string) => void>(() => undefined);

  /** A write reached Unknown: it joins the account, holds what its fill would take, and clears later. */
  function hold(request: PendingRequest, position?: Position): string {
    const { id, at } = stamp("pending");
    change((current) => holdPending(current, request, id, at, position));
    if (resolve === "stuck") {
      window.setTimeout(() => {
        change((current) => markStillChecking(current, id));
        setResolutions((current) => new Map(current).set(id, "stillChecking"));
      }, STILL_CHECKING_MS);
    } else {
      window.setTimeout(() => settleRef.current(id, resolve), resolveAfterMs);
    }
    return id;
  }

  /** The outcome came back by the client order ID: release or use the hold, write history, report once. */
  function settle(id: string, outcome: PendingOutcome) {
    const before = demoRef.current;
    const result = resolvePending(before, id, outcome, rulesFor, id);
    if (!result) return;
    change(() => result.account);
    setResolutions((current) => new Map(current).set(id, outcome));
    const report = resolutionReport(before, result.pending, outcome, rulesFor);
    recordResolution(result.pending, report, before, result.account);
    // The sheet that waited for it has nothing left to say: it closes, and the banner tells what became of the write.
    if (waiting.current?.id === id) waiting.current.close();
    // Its screen has nothing left to show either, once the order is no longer in the account.
    const { pending: write } = result;
    const orderId = write.kind === "cancel" ? write.orderId : id;
    const { positions: open, orders: resting, pending: checking = [] } = result.account;
    if (![...open, ...resting, ...checking].some((item) => item.id === orderId)) orderSettled(orderId, undefined);
    // Review still open on this order shows the outcome itself: no banner.
    if (reviewPending.current === id || !report.banner) return;
    announce(report.banner.text, report.banner.kind);
  }

  function recordResolution(p: PendingWrite, { row, notCompleted, endedFirst }: ResolutionReport, before: DemoAccount, after: DemoAccount) {
    if (notCompleted) {
      // Positions history only, at $0.00: nothing moved.
      const symbol = p.kind === "open" || p.kind === "limit" ? p.preview.marketSymbol : p.subject?.marketSymbol;
      const detail = p.kind === "open" || p.kind === "limit" ? `${p.preview.marketSymbol} ${leverage(p.preview.leverage)}` : p.subject ? subjectDetail(p.subject) : "USDC";
      record({
        title: notCompleted,
        detail,
        value: dollars(ZERO),
        tone: "neutral",
        note: endedFirst ? undefined : "Nothing charged",
        asset: symbol ? assetOf(symbol) : undefined,
        positionId: p.kind === "close" || p.kind === "addMargin" ? p.positionId : undefined,
      });
      return;
    }
    if (!row) return;
    switch (p.kind) {
      case "open":
        recordOpened(after, p.preview, `Opened ${sideWord(p.preview.direction)}`, p.id);
        setOpenedAt((current) => new Map(current).set(p.id, Date.now()));
        // Only for the Review that shows it: another order's result may be on screen by now.
        if (reviewPending.current === p.id) {
          setLastOpened(p.id);
          resultOf.current = p.id;
        }
        break;
      case "limit":
        recordLimitPlaced(p.preview);
        break;
      case "close": {
        const position = before.positions.find((x) => x.id === p.positionId);
        if (!position) break;
        const rules = rulesFor(position.marketSymbol);
        const estimate = closeEstimate(snapshot(position, p.markPrice, rules), p.share, rules);
        const cash = closeCash(position, estimate, rules);
        const net = cash.result;
        const all = p.share.greaterThanOrEqualTo(1);
        if (all) {
          setClosed((current) =>
            new Map(current).set(position.id, {
              marketSymbol: position.marketSymbol,
              direction: position.direction,
              kind: "closed",
              result: net,
              returned: cash.returned,
              margin: position.margin,
            }),
          );
        }
        const detail = `${position.marketSymbol} ${shownLeverage(position)}`;
        record({
          positionId: position.id,
          title: all ? `Closed ${sideWord(position.direction)}` : `Closed part · ${sideWord(position.direction)}`,
          detail,
          value: signedDollars(net),
          tone: net.isZero() ? "neutral" : net.isPositive() ? "gain" : "loss",
          note: "After fees",
          asset: assetOf(position.marketSymbol),
          cash: walletRow(row, detail),
        });
        break;
      }
      case "addMargin": {
        const position = before.positions.find((x) => x.id === p.positionId);
        if (!position) break;
        const after = { ...position, margin: position.margin.plus(p.amount) };
        const what = `${position.marketSymbol} ${shownLeverage(after)}`;
        record({
          positionId: position.id,
          title: "Margin added",
          detail: what,
          value: cashAmount(p.amount.negated()),
          tone: "neutral",
          note: `Margin ${dollars(after.margin)}`,
          asset: assetOf(position.marketSymbol),
          cash: walletRow(row, what),
        });
        break;
      }
      case "cancel": {
        const order = before.orders.find((o) => o.id === p.orderId);
        if (order) recordCancelled(order.preview);
        break;
      }
      case "send":
      case "addFunds": {
        const cash = walletRow(row, p.kind === "send" ? `To ${shortAddress(p.address)}` : "USDC");
        record({ ...cash, tone: "neutral", cash });
        break;
      }
    }
  }

  /** Events are kept in the order they are known; every list shows them newest first through the core. */
  function record(entry: Omit<HistoryEntry, "id" | "at">, happenedAt?: number) {
    const { id, at } = stamp("event");
    setHistory((current) => [...current, { ...entry, id, at: happenedAt ?? at }]);
  }
  const activity = useMemo(() => newestFirst(history), [history]);
  // Home's scroll when a person left it for a position, so Back lands where they were.
  const homeScroll = useRef(0);
  const restoreScroll = useRef<number | undefined>(undefined);

  /** A placed limit, answered at once or late: its margin moves to reserved. */
  function recordLimitPlaced(preview: OrderPreview) {
    const cash = walletRow(limitPlacedRow(preview), `${preview.marketSymbol} ${leverage(preview.leverage)}`);
    record({ ...cash, value: dollars(preview.margin), tone: "neutral", asset: assetOf(preview.marketSymbol), cash });
  }

  /** A cancelled limit, answered at once or late: its margin comes back. */
  function recordCancelled(preview: OrderPreview) {
    const cash = walletRow(limitCancelledRow(preview), `${preview.marketSymbol} ${leverage(preview.leverage)}`);
    record({ ...cash, tone: "neutral", asset: assetOf(preview.marketSymbol), cash });
  }

  /** An open or a limit fill, then the reward it earned: `after` is the account that holds both. */
  function recordOpened(after: DemoAccount, preview: OrderPreview, title: string, positionId: string, filledLimit = false) {
    // The cash ledger: the Wallet row is the change in available, with what is inside it.
    const detail = `${preview.marketSymbol} ${leverage(preview.leverage)}`;
    record({
      positionId,
      title,
      detail,
      value: dollars(preview.size),
      tone: "neutral",
      note: `Margin ${dollars(preview.margin)}`,
      asset: assetOf(preview.marketSymbol),
      cash: walletRow(filledLimit ? limitFilledRow(preview) : openedRow(preview), detail),
    });
    // The reward is an event of its own, above the open. It carries its market and no position, so the
    // market's activity lists it and the position's does not.
    const reward = rewardFor(after, positionId);
    if (!reward) return;
    const row = walletRow(rewardRow(reward.amount), reward.marketSymbol);
    record({ ...row, tone: "neutral", asset: assetOf(reward.marketSymbol), cash: row });
  }

  /**
   * A position the system ended: its summary, its row and the news of it. `whileDelayed`: the candles of a gap
   * showed it after the fact, so it happened at `at`, not now.
   */
  function recordEnding(ending: Ending, at: number, whileDelayed = false) {
    const { position } = ending;
    // An ending the person did not watch happen is announced: a banner anywhere but Home
    // and that position's detail, and the Home line until seen.
    const event = awayEventFrom(ending, at);
    // On its detail, and on the result that has just said it opened, the person is looking at it: that screen turns.
    const watching = (screen.name === "position" && screen.id === position.id) || (screen.name === "ticket" && resultOf.current === position.id);
    if (event && closedApp.current) {
      // Ended while the app was closed: the next open says so once, on the card, not as a banner or line.
      const seen = { ...event, seen: true };
      setAwayEvents((current) => [...current, seen]);
      setAwayCard((current) => [...current, seen]);
    } else if (event && !watching) {
      setAwayEvents((current) => [...current, event]);
      // Home says it in its own line, unless a sheet covers it.
      if (screen.name !== "home" || frontSheet()) {
        tell({
          ended: event.positionId,
          text: awayBanner(event),
          tone: event.kind === "liquidated" ? "liquidated" : "event",
          onOpen: () => openEndedRef.current([event]),
        });
      }
    }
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
        whileDelayed,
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
        cash: { title: "Liquidated", detail, value: dollars(ZERO), note: `Margin ${dollars(position.margin)} lost` },
      }, whileDelayed ? at : undefined);
    } else {
      record({
        positionId: position.id,
        title: `${ending.kind === "takeProfit" ? "Take profit" : "Stop loss"} · ${side}`,
        detail,
        value: signedDollars(ending.result),
        tone: ending.result.isNegative() ? "loss" : "gain",
        note: "After fees",
        asset: assetOf(position.marketSymbol),
        cash: {
          title: ending.kind === "takeProfit" ? "Take profit" : "Stop loss",
          detail,
          value: cashAmount(ending.returned),
          note: `After ${dollars(cents(ending.position.size.times(ending.price).dividedBy(ending.position.entryPrice).times(rulesFor(position.marketSymbol).feeRate)))} fee`,
        },
      });
    }
  }

  /** Prices came back and show that the mark reached the liquidation price while they were delayed. */
  function onGapLiquidation(positionId: string, price: Decimal, at: number) {
    const done = liquidateAt(demoRef.current, positionId, price);
    if (!done) return;
    change(() => done.account);
    recordEnding(done.ending, at, true);
  }

  // New marks: limits fill (fee charged then) and positions trigger (liquidation, then stop loss and take
  // profit), all in the core. A Stale market is skipped: nothing fills or triggers on an old price.
  useEffect(() => {
    if (session.feedError) return;
    const marks = new Map([...markets.values()].filter((m) => !session.isStale(m.symbol)).map((m) => [m.symbol, m.price] as const));
    const { account: next, events } = applyMarks(demoRef.current, marks, rulesFor, () => stamp("opened").id);
    if (events.limits.length === 0 && events.endings.length === 0) return;
    // The fill or trigger is an outside event (the scripted price), so state follows it here.
    change(() => next);
    for (const { order, positionId } of events.limits) {
      if (positionId === undefined) {
        recordCancelled(order.preview);
        tell({ text: limitFeeUnpaidText(order.preview), tone: "cancelled" });
        continue;
      }
      tell({ text: limitFilledText(order.preview), tone: "event", onOpen: () => openFilledRef.current(positionId) });
      recordOpened(next, order.preview, `Limit filled · ${sideWord(order.preview.direction)}`, positionId, true);
      setOpenedAt((current) => new Map(current).set(positionId, Date.now()));
    }
    for (const ending of events.endings) recordEnding(ending, session.now);
    for (const { order, positionId } of events.limits) orderSettledRef.current(order.id, positionId);
    closedApp.current = false;
    // Only new marks fill and trigger; the rest is read as it is then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [markets]);

  function go(next: Screen) {
    // The end of a close is seen on its detail and then on Positions, once.
    if (next.name !== "positions" || screen.name !== "position" || screen.id !== ending?.position.id) setEnding(undefined);
    // A new ticket starts with nothing opened from it.
    if (next.name === "ticket") setLastOpened(undefined);
    else reviewPending.current = undefined;
    resultOf.current = undefined;
    // A position can end under its open sheet: the sheet goes with it, and never opens on the next one.
    setSheet("none");
    setFundsOver(false);
    if (screen.name === "home") homeScroll.current = scrollPosition();
    setScreen(next);
    // The ending is on this screen: nothing else has to tell it.
    if (next.name === "position" && closed.has(next.id)) seenEndings(new Set([next.id]));
    // One that is still waiting its turn behind a sheet or other news has not been read.
    if (!front && news.length === 0) setConfirmation(undefined);
    scrollToPosition(0);
  }

  /** These endings have been read, by any way in: their news and Home's line go. */
  function seenEndings(ids: ReadonlySet<string>) {
    setAwayEvents((current) => current.map((e) => (ids.has(e.positionId) ? { ...e, seen: true } : e)));
    setNews((current) => current.filter((item) => item.ended === undefined || !ids.has(item.ended)));
  }

  /** View on an away event: the summary of the one position, or Positions history for two or more; then it is seen. */
  function openEnded(seen: readonly AwayEvent[]) {
    seenEndings(new Set(seen.map((e) => e.positionId)));
    const only = seen.length === 1 ? seen[0] : undefined;
    if (only) go({ name: "position", id: only.positionId, from: screen.name === "home" ? HOME : { name: "positions" } });
    else go({ name: "positions" });
  }

  /** Tap on a limit that filled: the position it became, and Back returns to where the news was read. */
  function openFilled(positionId: string) {
    const from = screen.name === "ticket" || screen.name === "position" ? screen.from : plain(screen);
    go({ name: "position", id: positionId, from });
  }

  /** The order whose screen is open has settled: it goes on as the position it became, or back when it was cancelled. */
  function orderSettled(orderId: string, positionId: string | undefined) {
    if (screen.name === "position" && screen.id === orderId) go(positionId === undefined ? screen.from : { ...screen, id: positionId });
  }

  /** Back, ours and the browser's: to the screen this one was opened from. Home comes back at its scroll. */
  function back(steps = 1) {
    const previous = stepsBack(screen, steps);
    if (!previous) return;
    if (previous.name === "home") restoreScroll.current = homeScroll.current;
    go(previous);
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
    go({ name: "ticket", symbol, direction: "long", from: plain(screen) });
  }

  function trade(symbol: string, direction: "long" | "short") {
    setRecent((current) => [symbol, ...current.filter((s) => s !== symbol)].slice(0, 2));
    go({ name: "ticket", symbol, direction, from: plain(screen) });
  }

  /** A filled market order becomes a position; a placed limit reserves its margin until it fills or is cancelled. A reserve never leaves the account, so Wallet shows it as "Reserved for orders", not as a transfer. */
  function onOrderOpened(outcome: OrderOutcome) {
    const { preview } = outcome;
    if (outcome.type === "limitOrderPlaced") {
      change((current) => placeLimit(current, preview, stamp("order").id));
      recordLimitPlaced(preview);
      setLastOpened(undefined);
      return;
    }
    const { id } = stamp("opened");
    const next = change((current) => openPosition(current, preview, id));
    setOpenedAt((current) => new Map(current).set(id, Date.now()));
    recordOpened(next, preview, `Opened ${sideWord(preview.direction)}`, id);
    setLastOpened(id);
    resultOf.current = id;
  }

  function cancelOrder(id: string) {
    const order = orders.find((o) => o.id === id);
    if (!order) return;
    // A cancel with no answer is a pending write too: the order stays, reading "Checking your cancel".
    if (forced.cancel) {
      setForced((f) => ({ ...f, cancel: false }));
      hold({ kind: "cancel", orderId: id, amount: order.preview.margin });
      return;
    }
    change((current) => cancelLimit(current, id));
    if (screen.name === "position" && screen.id === id) go(screen.from);
    confirm({ type: "orderCancelled", amount: order.preview.margin });
    recordCancelled(order.preview);
  }

  const detailId = screen.name === "position" ? screen.id : undefined;
  const detail = detailId ? snapshots.find((s) => s.position.id === detailId) : undefined;
  // What the position's sheets stand on. The sheet that closed it leaves over its last reading, as any other does.
  const under = detail ?? (ending?.position.id === detailId ? ending : undefined);
  const detailMarket = detail ? markets.get(detail.position.marketSymbol) : undefined;

  function onClosed(positionId: string, sheetEstimate: CloseEstimate) {
    const position = demoRef.current.positions.find((p) => p.id === positionId);
    const market = position && markets.get(position.marketSymbol);
    if (!position || !market) return;
    setSheet("none");
    const done = closePosition(demoRef.current, position.id, sheetEstimate.share, market.price, market.rules);
    if (!done) return;
    // What returned to available, in cents, as the core credited it: the banner and the ledger read the same figure.
    const { estimate, ending: closing, returned } = done;
    change(() => done.account);
    const all = closing !== undefined;
    if (closing) {
      setEnding(snapshot(position, market.price, market.rules));
      setClosed((current) =>
        new Map(current).set(position.id, {
          marketSymbol: position.marketSymbol,
          direction: position.direction,
          kind: "closed",
          result: closing.result,
          returned: closing.returned,
          margin: position.margin,
        }),
      );
    }
    if (!all) confirm({ type: "closedPart", share: estimate.share, returned });
    // The result after fees is the sum of the cash rows: gross, minus this close's fee and its share of the open fee.
    const cash = closeCash(position, estimate, rulesFor(position.marketSymbol));
    record({
      positionId: position.id,
      title: all ? `Closed ${sideWord(position.direction)}` : `Closed part · ${sideWord(position.direction)}`,
      detail: `${position.marketSymbol} ${shownLeverage(position)}`,
      value: signedDollars(cash.result),
      tone: cash.result.isZero() ? "neutral" : cash.result.isPositive() ? "gain" : "loss",
      note: "After fees",
      asset: assetOf(position.marketSymbol),
      cash: walletRow(closedRow(estimate.share, { returned, note: cash.note }), `${position.marketSymbol} ${shownLeverage(position)}`),
    });
  }

  function onMarginAdded(positionId: string, amount: Decimal) {
    const position = demoRef.current.positions.find((p) => p.id === positionId);
    if (!position) return;
    // The sheet stays open on its result; Done closes it.
    change((current) => addMarginTo(current, position.id, amount));
    const after = { ...position, margin: position.margin.plus(amount) };
    // Detail is "{market} {leverage} · {time}" only; the leverage now is the effective one.
    const what = `${position.marketSymbol} ${shownLeverage(after)}`;
    record({
      positionId: position.id,
      title: "Margin added",
      detail: what,
      value: cashAmount(amount.negated()),
      tone: "neutral",
      note: `Margin ${dollars(after.margin)}`,
      asset: assetOf(position.marketSymbol),
      cash: walletRow(marginAddedRow(amount), what),
    });
  }

  function onPositionAutoClose(autoClose: AutoClose) {
    if (!detail) return;
    const id = detail.position.id;
    setSheet("none");
    change((current) => setAutoClose(current, id, autoClose));
    confirm({ type: autoClose.takeProfit === undefined && autoClose.stopLoss === undefined ? "autoCloseRemoved" : "autoCloseSet" });
  }

  const ticketMarket = screen.name === "ticket" ? markets.get(screen.symbol) : undefined;
  // A close or margin on the open position is still being checked: its detail says so and pauses its writes.
  const detailPending = detail ? pending.find((p) => (p.kind === "close" || p.kind === "addMargin") && p.positionId === detail.position.id) : undefined;
  const detailPendingNote = detailPending
    ? `${detailPending.status === "stillChecking" ? "Still checking" : "Checking"} your ${detailPending.kind === "close" ? "close" : "margin"}. Changes are paused.`
    : undefined;
  // Open positions per market and side, for the count in the second position notice.
  const openSides = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of positions) counts.set(`${p.marketSymbol}:${p.direction}`, (counts.get(`${p.marketSymbol}:${p.direction}`) ?? 0) + 1);
    return counts;
  }, [positions]);
  const closeSheet = () => setSheet("none");
  // Add funds over the Add margin sheet, which waits under it with its amount.
  const [fundsOver, setFundsOver] = useState(false);
  const closeFunds = () => (fundsOver ? setFundsOver(false) : closeSheet());
  // A write belongs to the sheet that is open now: once that one changes, no sheet waits.
  useEffect(() => {
    waiting.current = undefined;
  }, [sheet, fundsOver]);
  const holdFor = (close: () => void, request: PendingRequest, position?: Position) => {
    waiting.current = { id: hold(request, position), close };
  };

  // Home's one line: Danger, then an unseen away event, then Caution; delayed
  // while a market the account uses is Stale or the feed failed.
  const riskiest = sortedByRisk(snapshots)[0];
  const usedSymbols = [...new Set([...positions.map((p) => p.marketSymbol), ...orders.map((o) => o.preview.marketSymbol)])];
  const delay = homeDelayed(usedSymbols, session.isStale, session.feedError, (s) => session.lastUpdate.get(s), session.now);
  const lastUpdated = delay.delayed && delay.ageMs !== undefined ? lastUpdatedText(session.now - delay.ageMs, session.now) : undefined;
  const slot = homeSlot(riskiest ? { positionId: riskiest.position.id, state: riskiest.assessment.state } : undefined, awayEvents, session.now);
  let homeLine: HomeLine | undefined;
  if (slot.kind === "away") {
    const only = slot.events.length === 1 ? slot.events[0] : undefined;
    homeLine = {
      kind: "away",
      text: awayHomeLine(slot.events),
      sentence: only ? awayBanner(only) : `${slot.events.length} positions closed.`,
      liquidated: only?.kind === "liquidated",
      onView: () => openEnded(slot.events),
    };
  } else if ((slot.kind === "danger" || slot.kind === "caution") && riskiest) {
    const state = slot.kind;
    const open = () => {
      go({ name: "position", id: riskiest.position.id, from: HOME });
    };
    homeLine = {
      kind: "risk",
      state,
      ticker: assetOf(riskiest.position.marketSymbol),
      side: riskiest.position.direction,
      distance: riskPercent(riskiest.risk.distanceToLiquidation),
      liquidation: liquidationPrice(riskiest.liquidationPrice, riskiest.position.direction),
      threshold: cautionThreshold(riskiest.assessment),
      delayed: delay.delayed,
      lastUpdated,
      onOpen: open,
      onAction: () => {
        open();
        if (state === "danger") setSheet("addMargin");
      },
    };
  }
  /** What a screen says of the prices it stands on: one cause, one banner. */
  const statusOf = (delayed: boolean, lastUpdate?: number): FeedStatus | undefined =>
    session.feedError ? { kind: "error", onRetry: session.retry } : delayed ? { kind: "stale", lastUpdate } : undefined;
  const heldMarkets = snapshots.some((s) => session.isStale(s.position.marketSymbol));

  useEffect(() => {
    settleRef.current = settle;
    openEndedRef.current = openEnded;
    openFilledRef.current = openFilled;
    orderSettledRef.current = orderSettled;
    session.connect(() => demoRef.current.positions, (id, outcome) => onGapLiquidation(id, outcome.price, outcome.at));
  });

  // On live prices the chart on screen asks for its candles; an ended position shows no chart.
  const chartSymbol = screen.name === "market" ? screen.symbol : detail?.position.marketSymbol;
  const { openChart } = session;
  useEffect(() => openChart(chartSymbol), [openChart, chartSymbol]);

  let content;
  if (ticketMarket) {
    content = (
      <TicketScreen
        key={`${ticketMarket.symbol}-${screen.name === "ticket" ? screen.direction : "long"}`}
        market={ticketMarket}
        available={available}
        initialDirection={screen.name === "ticket" ? screen.direction : "long"}
        initialLeverage={rememberedLeverageUnder(lastLeverage.get(ticketMarket.symbol), ticketMarket.maxLeverage, ticketMarket.rules)}
        onBack={() => back()}
        onAddFunds={() => setSheet("addFunds")}
        onLeverageChosen={(chosen) => setLastLeverage((current) => new Map(current).set(ticketMarket.symbol, chosen))}
        answer={forced.order ? orderAnswer : "filled"}
        onAnswered={() => setForced((f) => ({ ...f, order: false }))}
        onOpened={onOrderOpened}
        onDone={(outcome) =>
          outcome.type === "limitOrderPlaced" ? go({ name: "positions", focus: "orders" }) : travel("done", () => go({ name: "positions", ...(lastOpened ? { arriving: lastOpened } : {}) }))
        }
        stale={session.isStale(ticketMarket.symbol)}
        openSides={openSides}
        pendingWrites={pending}
        resolutions={resolutions}
        onUnknown={(preview) => {
          const id = hold({ kind: preview.kind.type === "limit" ? "limit" : "open", preview });
          reviewPending.current = id;
          return id;
        }}
        onLeft={(preview) => {
          hold({ kind: preview.kind.type === "limit" ? "limit" : "open", preview });
        }}
        onReviewClosed={() => {
          reviewPending.current = undefined;
        }}
        ended={lastOpened ? closed.get(lastOpened) : undefined}
        onView={() => lastOpened && travel("view", () => go({ name: "position", id: lastOpened, from: { name: "positions" } }))}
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
        onOpenOrder={(id) => go({ name: "position", id, from: { name: "positions" } })}
        onTab={onTab}
        onNewTrade={() => setSheet("picker")}
        status={statusOf(heldMarkets)}
        openedAt={openedAt}
        arriving={screen.arriving}
        closing={ending}
        pending={pending}
        onOpenPending={(id) => go({ name: "position", id, from: { name: "positions" } })}
      />
    );
  } else if (screen.name === "position") {
    const summary = closed.get(screen.id);
    const pendingOrder = pending.find((p) => p.id === screen.id);
    const restingOrder = orders.find((o) => o.id === screen.id);
    const symbol = detail?.position.marketSymbol ?? summary?.marketSymbol ?? (pendingOrder && "preview" in pendingOrder ? pendingOrder.preview.marketSymbol : restingOrder?.preview.marketSymbol);
    content = (
      <PositionDetail
        key={screen.id}
        snapshot={detail}
        last={ending?.position.id === screen.id ? ending : undefined}
        closed={summary}
        fundingRatePerHour={detailMarket?.stats.fundingRatePerHour}
        dayMove={detail ? dayMoveOf(detail.position.marketSymbol) : undefined}
        activity={activityFor(history, screen.id).slice(0, 4)}
        now={session.now}
        onBack={() => (ending ? travel("closed", () => back()) : back())}
        onAddMargin={() => setSheet("addMargin")}
        onClose={() => setSheet("close")}
        onEditAutoClose={() => setSheet("autoClose")}
        chart={symbol ? session.chart(symbol) : undefined}
        onRetryChart={() => session.openChart(symbol)}
        status={symbol ? statusOf(session.isStale(symbol), session.lastUpdate.get(symbol)) : undefined}
        pendingNote={detailPendingNote}
        pendingOrder={pendingOrder}
        restingOrder={restingOrder}
        cancelPending={pending.some((p) => p.kind === "cancel" && p.orderId === screen.id)}
        onCancelOrder={cancelOrder}
      />
    );
  } else if (screen.name === "markets") {
    content = (
      <MarketsScreen
        markets={markets}
        ranking={session.ranking}
        recent={recent}
        onOpenMarket={(symbol) => go({ name: "market", symbol, back: "markets" })}
        onTab={onTab}
        onNewTrade={() => setSheet("picker")}
        status={statusOf([...markets.keys()].some((symbol) => session.isStale(symbol)))}
        now={session.now}
      />
    );
  } else if (screen.name === "market" && markets.get(screen.symbol)) {
    const market = markets.get(screen.symbol);
    content = market ? (
      <MarketDetail
        key={market.symbol}
        market={market}
        positions={snapshots.filter((s) => s.position.marketSymbol === market.symbol)}
        available={available}
        activity={activity.filter((h) => h.asset === market.baseAsset).slice(0, 3)}
        now={session.now}
        onBack={() => back()}
        onOpenPosition={(id) => go({ name: "position", id, from: screen })}
        onTrade={(direction) => trade(market.symbol, direction)}
        chart={session.chart(market.symbol)}
        onRetryChart={() => session.openChart(market.symbol)}
        status={statusOf(session.isStale(market.symbol), session.lastUpdate.get(market.symbol))}
      />
    ) : null;
  } else if (screen.name === "wallet") {
    content = (
      <WalletScreen
        account={account}
        history={activity}
        status={statusOf(heldMarkets)}
        now={session.now}
        pending={pending}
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
        ranking={session.ranking}
        account={account}
        rewards={rewardCards(demo)}
        onAction={onHomeAction}
        onTab={onTab}
        onOpenMarket={(symbol) => go({ name: "market", symbol, back: "home" })}
        line={homeLine}
        awayCard={
          awayCard.length > 0
            ? {
                text: awayCardText(awayCard),
                count: awayCard.length,
                onView: () => {
                  setAwayCard([]);
                  openEndedRef.current(awayCard);
                },
              }
            : undefined
        }
        status={statusOf(delay.delayed)}
        now={session.now}
        lastUpdated={lastUpdated}
      />
    );
  }

  // A liquidation goes before the others that wait. Home has its own line for a position that ended, and shows it
  // when no sheet covers it.
  const waitingNews = front || screen.name !== "home" ? news : news.filter((item) => item.ended === undefined);
  const nextNews = waitingNews.find((item) => item.tone === "liquidated") ?? waitingNews[0];

  useBrowserBack(depthOf(screen), back);
  useScreenFocus(screen);

  // Bring the Orders section into view when a result asks for it; Home comes back at its scroll.
  useEffect(() => {
    if (screen.name === "positions" && screen.focus === "orders") document.getElementById("orders")?.scrollIntoView();
    if (screen.name === "home" && restoreScroll.current !== undefined) {
      scrollToPosition(restoreScroll.current);
      restoreScroll.current = undefined;
    }
  }, [screen]);

  return (
    <HiddenContext.Provider value={hiding}>
      {content}
      {contextSlot ? createPortal(<ContextPanel reading={contextReading(snapshots)} source={source} />, contextSlot) : null}
      {/* Over a sheet only news shows. A confirmation waits for the screen it is about. */}
      <ConfirmationBanner confirmation={front ? undefined : (nextNews ?? confirmation)} screen={screen} onDone={clearBanner} sayOnce={sayOnce} />
      {front && nextNews ? <NoticeOver key={nextNews.key} notice={nextNews} front={front} quiet={quiet} onDone={clearBanner} sayOnce={sayOnce} /> : null}
      <SendSheet
        open={sheet === "send"}
        available={available}
        outcome={forced.send ? sendOutcome : "sent"}
        onNotSent={() => setForced((f) => ({ ...f, send: false }))}
        onClose={closeSheet}
        pendingWrites={pending}
        onAddFunds={() => setFundsOver(true)}
        onUnknown={(amount, fee, address) => {
          holdFor(closeSheet, { kind: "send", amount, fee, address });
        }}
        onViewWallet={() => {
          setSheet("none");
          go({ name: "wallet" });
        }}
        onSent={(total, address) => {
          change((current) => debit(current, total));
          const value = cashAmount(total.negated());
          const detail = `To ${shortAddress(address)}`;
          record({
            title: "Sent USDC",
            detail,
            value,
            tone: "neutral",
            note: "Incl. $1.00 fee",
            cash: { title: "Sent USDC", detail, value, note: "Incl. $1.00 fee" },
          });
        }}
      />
      <MarketPicker open={sheet === "picker"} markets={markets} ranking={session.ranking} recent={recent} onPick={pick} onClose={closeSheet} />
      <AddFundsSheet
        open={sheet === "addFunds" || fundsOver}
        available={available}
        outcome={forced.add ? addFundsOutcome : "added"}
        onFailed={() => setForced((f) => ({ ...f, add: false }))}
        onUnknown={(amount) => {
          holdFor(closeFunds, { kind: "addFunds", amount });
        }}
        onViewWallet={() => {
          setSheet("none");
          go({ name: "wallet" });
        }}
        onAdded={(amount) => {
          change((current) => credit(current, amount));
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
        onClose={closeFunds}
      />
      {under ? (
        <>
          <CloseSheet
            open={sheet === "close"}
            snapshot={under}
            base={assetOf(under.position.marketSymbol)}
            rules={rulesFor(under.position.marketSymbol)}
            answer={forced.close ? closeAnswer : "done"}
            onAnswered={() => setForced((f) => ({ ...f, close: false }))}
            onClosed={(estimate) => onClosed(under.position.id, estimate)}
            onUnknown={(estimate) => {
              const { position } = under;
              holdFor(closeSheet, {
                kind: "close",
                positionId: position.id,
                share: estimate.share,
                markPrice: under.markPrice,
                returned: closeCash(position, estimate, rulesFor(position.marketSymbol)).returned,
              }, position);
            }}
            stale={session.isStale(under.position.marketSymbol)}
            onClose={closeSheet}
          />
          <AddMarginSheet
            open={sheet === "addMargin"}
            snapshot={under}
            available={available}
            rules={rulesFor(under.position.marketSymbol)}
            dayMove={dayMoveOf(under.position.marketSymbol)}
            answer={forced.margin ? marginAnswer : "done"}
            onAnswered={() => setForced((f) => ({ ...f, margin: false }))}
            onAdded={(amount) => onMarginAdded(under.position.id, amount)}
            onUnknown={(amount) => {
              holdFor(closeSheet, { kind: "addMargin", positionId: under.position.id, amount }, under.position);
            }}
            stale={session.isStale(under.position.marketSymbol)}
            onAddFunds={() => setFundsOver(true)}
            onClose={closeSheet}
          />
          <AutoCloseSheet
            open={sheet === "autoClose"}
            isLimit={false}
            current={under.position.autoClose}
            basis={{
              direction: under.position.direction,
              referencePrice: under.markPrice,
              leverage: under.position.leverage,
              liquidationPrice: under.liquidationPrice,
              size: under.position.size,
              entryPrice: under.position.entryPrice,
              margin: under.position.margin,
            }}
            onSet={onPositionAutoClose}
            stale={session.isStale(under.position.marketSymbol)}
            points={session.chart(under.position.marketSymbol)?.points.day ?? []}
            danger={under.assessment.state === "danger"}
            onClose={closeSheet}
          />
        </>
      ) : null}
    </HiddenContext.Provider>
  );
}
