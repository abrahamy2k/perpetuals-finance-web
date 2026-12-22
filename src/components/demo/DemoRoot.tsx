"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AddFundsOutcome } from "@/core/addFunds";
import type { Decimal } from "@/core/decimal";
import { ZERO, cents } from "@/core/decimal";
import type { DemoAccount } from "@/core/account";
import { addMarginTo, applyMarks, cancelLimit, closePosition, credit, debit, openPosition, placeLimit, reservedForOrders, setAutoClose } from "@/core/account";
import { DEMO_AVAILABLE, DEMO_POSITIONS, DEMO_RULES, DEMO_SOL_STATS } from "@/core/demoData";
import { dollars, effectiveLeverage, leverage, liquidationPrice, riskPercent, signedDollars } from "@/core/format";
import { sortedByRisk } from "@/core/risk";
import type { HistoryEntry } from "@/core/history";
import { activityFor, cashAmount, newestFirst, seededHistory, seededOpenedAt } from "@/core/history";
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
import type { HomeAction, HomeLine, HomeStatus } from "./HomeScreen";
import { HomeScreen } from "./HomeScreen";
import { MarketDetail } from "./MarketDetail";
import { MarketPicker } from "./MarketPicker";
import { MarketsScreen } from "./MarketsScreen";
import type { ClosedSummary } from "./PositionDetail";
import { PositionDetail } from "./PositionDetail";
import { PositionsScreen } from "./PositionsScreen";
import { SendSheet } from "./SendSheet";
import { TicketScreen } from "./TicketScreen";
import type { FeedMode, PendingResolve, ScriptedMove } from "./feedMode";
import type { PendingOutcome, PendingRequest, PendingWrite } from "@/core/pending";
import { heldWhileChecking, holdPending, markStillChecking, pendingBanner, resolvePending } from "@/core/pending";
import type { AwayEvent } from "@/core/home";
import { awayBanner, awayEventFrom, awayHomeLine, homeDelayed, homeSlot } from "@/core/home";
import { cautionThreshold } from "@/core/copy";
import { lastUpdatedText } from "./StaleNote";
import { createPortal } from "react-dom";
import { contextReading } from "@/core/contextPanel";
import { ContextPanel } from "./ContextPanel";
import { scrollPosition, scrollToPosition } from "./frame";
import type { CashRow } from "@/core/ledger";
import { closeCash, closedRow, limitFilledRow, limitPlacedRow, openedRow, rewardRow } from "@/core/ledger";
import { rewardCards, rewardFor } from "@/core/rewards";
import { closeEstimate, snapshot } from "@/core/position";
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

const sideWord = (direction: "long" | "short") => (direction === "long" ? "long" : "short");
/** A core cash row as Wallet shows it. */
const walletRow = (row: CashRow, detail: string) => ({ title: row.title, detail, value: cashAmount(row.amount), note: row.note });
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
  /** How an unknown write clears in the demo, and when (flows.md §6 step 7 and 8). */
  readonly resolve?: PendingResolve | undefined;
  readonly resolveAfterMs?: number | undefined;
  /** Endings from the first scripted move count as while the app was closed (review fixture `while-away`). */
  readonly whileAway?: boolean | undefined;
  /** At 1100 px and wider, where the context panel goes (flows.md §5 P). */
  readonly contextSlot?: HTMLElement | null | undefined;
}

/** Still checking, in the demo, for a write that never clears (`resolve=stuck`). */
const STILL_CHECKING_MS = 20_000;

/**
 * The demo app once the notice is read: one account (available, positions, limit orders, history),
 * the screens and the sheets over them. Everything is simulated on the scripted prices.
 */
export function DemoRoot({
  sendOutcome,
  addFundsOutcome,
  orderAnswer,
  closeAnswer,
  marginAnswer,
  feed,
  move,
  resolve = "filled",
  resolveAfterMs = 12_000,
  whileAway = false,
  contextSlot,
}: DemoRootProps) {
  // The While you were away card (flows.md §5 L, §8): what ended while the app was closed.
  const [awayCard, setAwayCard] = useState<{ readonly text: string; readonly events: readonly AwayEvent[] } | undefined>(undefined);
  const closedApp = useRef(whileAway);
  // The account (available, positions, resting limits) changes only through the core (src/core/account.ts).
  const [demo, setDemo] = useState<DemoAccount>({ available: DEMO_AVAILABLE, positions: DEMO_POSITIONS, orders: [] });
  const { available, positions, orders } = demo;
  const [history, setHistory] = useState<readonly HistoryEntry[]>(() => seededHistory(Date.now()));
  // When each open position opened: the seeded ones match their history rows (flows.md §7).
  const [openedAt, setOpenedAt] = useState<ReadonlyMap<string, number>>(() => seededOpenedAt(Date.now()));
  const [closed, setClosed] = useState<ReadonlyMap<string, ClosedSummary>>(new Map());
  const reserved = useMemo(() => reservedForOrders(demo), [demo]);
  const held = useMemo(() => heldWhileChecking(demo), [demo]);
  const pending = demo.pending ?? [];
  const session = useDemoSession(available, positions, feed, move, reserved, held);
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
  const announce = (text: string, tone: Confirmation["tone"]) => setConfirmation((current) => ({ text, tone, key: (current?.key ?? 0) + 1 }));
  // An event while away holds the bottom slot until it is tapped or dismissed; a confirmation waits behind it.
  const [eventBanner, setEventBanner] = useState<Confirmation | undefined>(undefined);
  const [awayEvents, setAwayEvents] = useState<readonly AwayEvent[]>([]);
  const clearConfirmation = useCallback(() => setConfirmation(undefined), []);
  const clearEvent = useCallback(() => setEventBanner(undefined), []);

  // Pending writes (flows.md §6, v2.5): what each became, and the one an open Review is showing.
  const demoRef = useRef(demo);
  useEffect(() => {
    demoRef.current = demo;
  });
  const [resolutions, setResolutions] = useState<ReadonlyMap<string, PendingOutcome | "stillChecking">>(new Map());
  const reviewPending = useRef<string | undefined>(undefined);
  const settleRef = useRef<(id: string, outcome: PendingOutcome) => void>(() => undefined);
  const openEndedRef = useRef<(events: readonly AwayEvent[]) => void>(() => undefined);

  /** A write reached Unknown: it joins the account, holds what its fill would take, and clears later. */
  function hold(request: PendingRequest): string {
    const { id, at } = stamp("pending");
    setDemo((current) => holdPending(current, request, id, at));
    if (resolve === "stuck") {
      window.setTimeout(() => {
        setDemo((current) => markStillChecking(current, id));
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
    const result = resolvePending(before, id, outcome, DEMO_RULES, id);
    if (!result) return;
    demoRef.current = result.account;
    setDemo(result.account);
    setResolutions((current) => new Map(current).set(id, outcome));
    recordResolution(result.pending, outcome, before, result.account);
    // Review still open on this order shows the outcome itself: no banner.
    if (reviewPending.current === id) return;
    const banner = pendingBanner(result.pending, outcome);
    announce(banner.text, banner.kind);
  }

  function recordResolution(p: PendingWrite, outcome: PendingOutcome, before: DemoAccount, after: DemoAccount) {
    if (outcome !== "filled") {
      // Positions history only, at $0.00 (nothing moved), the same titles as iOS.
      const sent = outcome === "notSent";
      const titles: Record<PendingWrite["kind"], string> = {
        open: "",
        limit: "",
        close: sent ? "Close not sent" : "Close not done",
        addMargin: sent ? "Margin not sent" : "Margin not added",
        cancel: sent ? "Cancel not sent" : "Cancel not done",
        send: sent ? "Send not sent" : "Send not accepted",
        addFunds: "Add funds not done",
      };
      const title =
        p.kind === "open" || p.kind === "limit" ? `${p.preview.direction === "long" ? "Long" : "Short"} not ${sent ? "sent" : "placed"}` : titles[p.kind];
      const what =
        p.kind === "open" || p.kind === "limit"
          ? { detail: `${p.preview.marketSymbol} ${leverage(p.preview.leverage)}`, asset: assetOf(p.preview.marketSymbol), positionId: undefined }
          : p.kind === "close" || p.kind === "addMargin"
            ? (() => {
                const position = before.positions.find((x) => x.id === p.positionId);
                return {
                  detail: position ? `${position.marketSymbol} ${shownLeverage(position)}` : "Position",
                  asset: position ? assetOf(position.marketSymbol) : undefined,
                  positionId: position?.id,
                };
              })()
            : { detail: "USDC", asset: undefined, positionId: undefined };
      record({ title, detail: what.detail, value: dollars(ZERO), tone: "neutral", note: "Nothing charged", asset: what.asset, positionId: what.positionId });
      return;
    }
    switch (p.kind) {
      case "open":
        recordOpened(after, p.preview, `Opened ${sideWord(p.preview.direction)}`, p.id);
        setOpenedAt((current) => new Map(current).set(p.id, Date.now()));
        setLastOpened(p.id);
        break;
      case "limit":
        record({
          title: `Limit ${sideWord(p.preview.direction)} placed`,
          detail: `${p.preview.marketSymbol} ${leverage(p.preview.leverage)}`,
          value: dollars(p.preview.margin),
          tone: "neutral",
          note: "Reserved",
          asset: assetOf(p.preview.marketSymbol),
        });
        break;
      case "close": {
        const position = before.positions.find((x) => x.id === p.positionId);
        if (!position) break;
        const estimate = closeEstimate(snapshot(position, p.markPrice, DEMO_RULES), p.share, DEMO_RULES);
        const cash = closeCash(position, estimate, DEMO_RULES);
        const net = cash.result;
        const all = p.share.greaterThanOrEqualTo(1);
        if (all) {
          setClosed((current) =>
            new Map(current).set(position.id, {
              marketSymbol: position.marketSymbol,
              direction: position.direction,
              kind: "closed",
              result: net,
              returned: p.returned,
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
          cash: walletRow(closedRow(p.share, { returned: p.returned, note: cash.note }), detail),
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
          cash: { title: "Margin added", detail: what, value: cashAmount(p.amount.negated()), note: "To position" },
        });
        break;
      }
      case "cancel":
        record({ title: "Limit order cancelled", detail: "Order", value: cashAmount(p.amount), tone: "neutral", note: "To available" });
        break;
      case "send": {
        const value = cashAmount(p.amount.plus(p.fee).negated());
        const detail = `To ${shortAddress(p.address)}`;
        record({ title: "Sent USDC", detail, value, tone: "neutral", note: `Incl. ${dollars(p.fee)} fee`, cash: { title: "Sent USDC", detail, value, note: `Incl. ${dollars(p.fee)} fee` } });
        break;
      }
      case "addFunds": {
        const value = cashAmount(p.amount);
        record({ title: "Add funds", detail: "USDC", value, tone: "neutral", note: "To available", cash: { title: "Add funds", detail: "USDC", value, note: "To available" } });
        break;
      }
    }
  }

  /** Events are kept in the order they happen; every list shows them newest first through the core (N5). */
  function record(entry: Omit<HistoryEntry, "id" | "at">) {
    const { id, at } = stamp("event");
    setHistory((current) => [...current, { ...entry, id, at }]);
  }
  const activity = useMemo(() => newestFirst(history), [history]);
  // Home's scroll when a person left it for P2, so Back lands where they were.
  const homeScroll = useRef(0);
  const restoreScroll = useRef<number | undefined>(undefined);

  /** An open or a limit fill, then the reward it earned: `after` is the account that holds both. */
  function recordOpened(after: DemoAccount, preview: OrderPreview, title: string, positionId: string, filledLimit = false) {
    // The cash ledger (flows.md §7, v2.6): the Wallet row is the change in available, with what is inside it.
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
      recordOpened(next, order.preview, `Limit filled · ${sideWord(order.preview.direction)}`, positionId, true);
      setOpenedAt((current) => new Map(current).set(positionId, Date.now()));
    }
    const now = session.now;
    for (const ending of events.endings) {
      const { position } = ending;
      // An ending the person did not watch happen is announced (flows.md §5 L): a banner anywhere but Home
      // and that position's P2, and the Home line until seen.
      const event = awayEventFrom(ending, now);
      const watching = screen.name === "position" && screen.id === position.id;
      if (event && closedApp.current) {
        // Ended while the app was closed: the next open says so once, on the card, not as a banner or line.
        const seen = { ...event, seen: true };
        setAwayEvents((current) => [...current, seen]);
        setAwayCard((current) => ({
          text: `While the app was closed, ${awayBanner(event)}`,
          events: [...(current?.events ?? []), seen],
        }));
      } else if (event && !watching) {
        setAwayEvents((current) => [...current, event]);
        if (screen.name !== "home") {
          setEventBanner((current) => ({
            text: awayBanner(event),
            tone: event.kind === "liquidated" ? "liquidated" : "event",
            key: (current?.key ?? 0) + 1000,
            onOpen: () => openEndedRef.current([event]),
          }));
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
          cash: {
            title: ending.kind === "takeProfit" ? "Take profit" : "Stop loss",
            detail,
            value: cashAmount(ending.returned),
            note: `After ${dollars(cents(ending.position.size.times(ending.price).dividedBy(ending.position.entryPrice).times(DEMO_RULES.feeRate)))} fee`,
          },
        });
      }
    }
    closedApp.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [markets]);

  function go(next: Screen) {
    if (next.name !== "ticket") reviewPending.current = undefined;
    setScreen(next);
    setConfirmation(undefined);
    scrollToPosition(0);
  }

  /** View on an away event: the P2 summary of the one position, or Positions history for two or more; then it is seen. */
  function openEnded(seen: readonly AwayEvent[]) {
    const ids = new Set(seen.map((e) => e.positionId));
    setAwayEvents((current) => current.map((e) => (ids.has(e.positionId) ? { ...e, seen: true } : e)));
    setEventBanner(undefined);
    const only = seen.length === 1 ? seen[0] : undefined;
    if (only) go({ name: "position", id: only.positionId, from: screen.name === "home" ? { name: "home" } : { name: "positions" } });
    else go({ name: "positions" });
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
        cash: walletRow(limitPlacedRow(preview), `${preview.marketSymbol} ${leverage(preview.leverage)}`),
      });
      setLastOpened(undefined);
      return;
    }
    const { id } = stamp("opened");
    const next = openPosition(demoRef.current, preview, id);
    demoRef.current = next;
    setDemo(next);
    setOpenedAt((current) => new Map(current).set(id, Date.now()));
    recordOpened(next, preview, `Opened ${sideWord(preview.direction)}`, id);
    setLastOpened(id);
  }

  function cancelOrder(id: string) {
    const order = orders.find((o) => o.id === id);
    if (!order) return;
    // A cancel with no answer is a pending write too: the order stays, reading "Checking your cancel".
    if (forced.order && orderAnswer === "unknown") {
      setForced((f) => ({ ...f, order: false }));
      hold({ kind: "cancel", orderId: id, amount: order.preview.margin });
      return;
    }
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
      cash: { title, detail: what, value: cashAmount(order.preview.margin), note: "To available" },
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
    // What returned to available, in cents, as the core credited it: the banner and the ledger read the same figure.
    const { estimate, ending, returned } = done;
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
    if (!all) confirm({ type: "closedPart", share: estimate.share, returned });
    // The result after fees is the sum of the cash rows: gross, minus this close's fee and its share of the open fee.
    const cash = closeCash(position, estimate, DEMO_RULES);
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
      cash: { title: "Margin added", detail: what, value: cashAmount(amount.negated()), note: "To position" },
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
  // A close or margin on the open position is still being checked: P2 says so and pauses its writes.
  const detailPending = detail ? pending.find((p) => (p.kind === "close" || p.kind === "addMargin") && p.positionId === detail.position.id) : undefined;
  const detailPendingNote = detailPending
    ? detailPending.status === "stillChecking"
      ? "Still checking. Do not place it again until this clears."
      : detailPending.kind === "close"
        ? "Checking your close. Changes to this position are paused until it clears."
        : "Checking your added margin. Changes to this position are paused until it clears."
    : undefined;
  // Open positions per market and side, for the count in the second position notice (flows.md §5 J).
  const openSides = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of positions) counts.set(`${p.marketSymbol}:${p.direction}`, (counts.get(`${p.marketSymbol}:${p.direction}`) ?? 0) + 1);
    return counts;
  }, [positions]);
  const closeSheet = () => setSheet("none");

  // Home's one line (flows.md §2, §5 L and M): Danger, then an unseen away event, then Caution; delayed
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
      homeScroll.current = scrollPosition();
      go({ name: "position", id: riskiest.position.id, from: { name: "home" } });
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
  const homeStatus: HomeStatus | undefined = session.feedError ? { kind: "error", onRetry: session.retry } : delay.delayed ? { kind: "stale" } : undefined;

  useEffect(() => {
    settleRef.current = settle;
    openEndedRef.current = openEnded;
  });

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
        pendingWrites={pending}
        resolutions={resolutions}
        onUnknown={(preview) => {
          const id = hold({ kind: preview.kind.type === "limit" ? "limit" : "open", preview });
          reviewPending.current = id;
          return id;
        }}
        onReviewClosed={() => {
          reviewPending.current = undefined;
        }}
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
        pending={pending}
        onOpenPending={(id) => go({ name: "position", id, from: { name: "positions" } })}
      />
    );
  } else if (screen.name === "position") {
    const summary = closed.get(screen.id);
    const pendingOrder = pending.find((p) => p.id === screen.id);
    const symbol = detail?.position.marketSymbol ?? summary?.marketSymbol ?? (pendingOrder && "preview" in pendingOrder ? pendingOrder.preview.marketSymbol : undefined);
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
        pendingNote={detailPendingNote}
        pendingOrder={pending.find((p) => p.id === screen.id)}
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
        account={account}
        rewards={rewardCards(demo)}
        onAction={onHomeAction}
        onTab={onTab}
        onOpenMarket={(symbol) => go({ name: "market", symbol, back: "home" })}
        line={homeLine}
        awayCard={
          awayCard
            ? {
                text: awayCard.text,
                onView: () => {
                  const events = awayCard.events;
                  setAwayCard(undefined);
                  openEndedRef.current(events);
                },
              }
            : undefined
        }
        status={homeStatus}
        lastUpdated={lastUpdated}
      />
    );
  }

  // Bring the Orders section into view when a result asks for it; Home comes back at its scroll.
  useEffect(() => {
    if (screen.name === "positions" && screen.focus === "orders") document.getElementById("orders")?.scrollIntoView();
    if (screen.name === "home" && restoreScroll.current !== undefined) {
      scrollToPosition(restoreScroll.current);
      restoreScroll.current = undefined;
    }
  }, [screen]);

  const screenName =
    sheet === "addMargin"
      ? "Add margin"
      : sheet === "close"
        ? "Close"
        : sheet === "send"
          ? "Send USDC"
          : sheet === "addFunds"
            ? "Add funds"
            : sheet === "picker"
              ? "New trade"
              : sheet === "autoClose"
                ? "Auto close"
                : { home: "Home", markets: "Markets", market: "Market", positions: "Positions", position: "Position", ticket: "Trade", wallet: "Wallet" }[screen.name];

  return (
    <>
      {content}
      {contextSlot ? createPortal(<ContextPanel screen={screenName} reading={contextReading(snapshots)} />, contextSlot) : null}
      {screen.name !== "home" && eventBanner ? (
        <ConfirmationBanner confirmation={eventBanner} onDone={clearEvent} />
      ) : (
        <ConfirmationBanner confirmation={confirmation} onDone={clearConfirmation} />
      )}
      <SendSheet
        open={sheet === "send"}
        available={available}
        outcome={forced.send ? sendOutcome : "sent"}
        onNotSent={() => setForced((f) => ({ ...f, send: false }))}
        stale={session.feedError || [...markets.keys()].some((symbol) => session.isStale(symbol))}
        onClose={closeSheet}
        pendingWrites={pending}
        onUnknown={(amount, fee, address) => {
          hold({ kind: "send", amount, fee, address });
        }}
        onViewWallet={() => {
          setSheet("none");
          go({ name: "wallet" });
        }}
        onSent={(total, address) => {
          setDemo((current) => debit(current, total));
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
      <MarketPicker open={sheet === "picker"} markets={markets} recent={recent} onPick={pick} onClose={closeSheet} />
      <AddFundsSheet
        open={sheet === "addFunds"}
        available={available}
        outcome={forced.add ? addFundsOutcome : "added"}
        onFailed={() => setForced((f) => ({ ...f, add: false }))}
        onUnknown={(amount) => {
          hold({ kind: "addFunds", amount });
        }}
        onViewWallet={() => {
          setSheet("none");
          go({ name: "wallet" });
        }}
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
            onUnknown={(estimate) => {
              const { position } = detail;
              hold({
                kind: "close",
                positionId: position.id,
                share: estimate.share,
                markPrice: detail.markPrice,
                returned: cents(position.margin.times(estimate.share).plus(estimate.netPnL)),
              });
            }}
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
            onUnknown={(amount) => {
              hold({ kind: "addMargin", positionId: detail.position.id, amount });
            }}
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
