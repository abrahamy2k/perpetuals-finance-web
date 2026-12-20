"use client";

import { useState } from "react";
import type { AddFundsOutcome } from "@/core/addFunds";
import type { Decimal } from "@/core/decimal";
import type { OrderOutcome } from "@/core/orderFlow";
import type { Position } from "@/core/types";
import { DEMO_AVAILABLE, DEMO_POSITIONS, DEMO_RULES } from "@/core/demoData";
import type { SendOutcome } from "@/core/send";
import { rememberedLeverage } from "@/core/ticket";
import { AddFundsSheet } from "./AddFundsSheet";
import type { HomeAction } from "./HomeScreen";
import { HomeScreen } from "./HomeScreen";
import { MarketPicker } from "./MarketPicker";
import { SendSheet } from "./SendSheet";
import type { VenueAnswer } from "@/core/orderAnswer";
import { TicketScreen } from "./TicketScreen";
import { useDemoSession } from "./useDemoSession";

type Screen = { readonly name: "home" } | { readonly name: "ticket"; readonly symbol: string };

/** Last leverage per market, seeded from the demo account's open positions (SOL 5X, ETH 10X…). */
const OPENING_LEVERAGE: ReadonlyMap<string, number> = new Map(DEMO_POSITIONS.map((p) => [p.marketSymbol, p.leverage]));

export interface DemoRootProps {
  readonly sendOutcome: SendOutcome;
  readonly addFundsOutcome: AddFundsOutcome;
  readonly orderAnswer: VenueAnswer;
}

/** The demo app once the notice is read: one account, Home and the trade ticket, and the sheets over them. */
export function DemoRoot({ sendOutcome, addFundsOutcome, orderAnswer }: DemoRootProps) {
  const [available, setAvailable] = useState<Decimal>(DEMO_AVAILABLE);
  const [opened, setOpened] = useState<readonly Position[]>([]);
  const { markets, account } = useDemoSession(available, opened);
  const [screen, setScreen] = useState<Screen>({ name: "home" });
  const [sheet, setSheet] = useState<"none" | "send" | "picker" | "addFunds">("none");
  const [recent, setRecent] = useState<readonly string[]>(["SOL-USD", "ETH-USD"]);
  // A forced review outcome (?send=, ?add=) applies to the first try of the visit only.
  const [forcedSend, setForcedSend] = useState(sendOutcome !== "sent");
  const [forcedAdd, setForcedAdd] = useState(addFundsOutcome !== "added");
  const [forcedOrder, setForcedOrder] = useState(orderAnswer !== "filled");
  const [lastLeverage, setLastLeverage] = useState<ReadonlyMap<string, number>>(OPENING_LEVERAGE);

  function go(next: Screen) {
    setScreen(next);
    window.scrollTo({ top: 0 });
  }

  function onHomeAction(action: HomeAction) {
    setSheet(action === "addFunds" ? "addFunds" : action === "send" ? "send" : "picker");
  }

  function pick(symbol: string) {
    setSheet("none");
    setRecent((current) => [symbol, ...current.filter((s) => s !== symbol)].slice(0, 2));
    go({ name: "ticket", symbol });
  }

  /** A filled market order becomes a position: its margin and fee leave available. */
  function onOrderOpened(outcome: OrderOutcome) {
    const { preview } = outcome;
    if (outcome.type === "limitOrderPlaced") return;
    setAvailable((current) => current.minus(preview.margin).minus(preview.fee));
    setOpened((current) => [
      ...current,
      {
        id: `opened-${current.length + 1}`,
        marketSymbol: preview.marketSymbol,
        direction: preview.direction,
        leverage: preview.leverage,
        margin: preview.margin,
        size: preview.size,
        entryPrice: preview.entryPrice,
        autoClose: preview.autoClose,
      },
    ]);
  }

  const ticketMarket = screen.name === "ticket" ? markets.get(screen.symbol) : undefined;
  const closeSheet = () => setSheet("none");

  return (
    <>
      {ticketMarket ? (
        <TicketScreen
          key={ticketMarket.symbol}
          market={ticketMarket}
          available={available}
          initialDirection="long"
          initialLeverage={rememberedLeverage(lastLeverage.get(ticketMarket.symbol), DEMO_RULES)}
          onBack={() => go({ name: "home" })}
          onAddFunds={() => setSheet("addFunds")}
          onLeverageChosen={(leverage) => setLastLeverage((current) => new Map(current).set(ticketMarket.symbol, leverage))}
          answer={forcedOrder ? orderAnswer : "filled"}
          onAnswered={() => setForcedOrder(false)}
          onOpened={onOrderOpened}
          onDone={() => go({ name: "home" })}
        />
      ) : (
        <HomeScreen markets={markets} account={account} onAction={onHomeAction} />
      )}
      <SendSheet
        open={sheet === "send"}
        available={available}
        outcome={forcedSend ? sendOutcome : "sent"}
        onNotSent={() => setForcedSend(false)}
        onClose={closeSheet}
        onSent={(total) => setAvailable((current) => current.minus(total))}
      />
      <MarketPicker open={sheet === "picker"} markets={markets} recent={recent} onPick={pick} onClose={closeSheet} />
      <AddFundsSheet
        open={sheet === "addFunds"}
        available={available}
        outcome={forcedAdd ? addFundsOutcome : "added"}
        onFailed={() => setForcedAdd(false)}
        onAdded={(amount) => setAvailable((current) => current.plus(amount))}
        onClose={closeSheet}
      />
    </>
  );
}
