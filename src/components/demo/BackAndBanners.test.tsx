// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { exact } from "@/core/decimal";
import { DEMO_AVAILABLE, DEMO_POSITIONS, DEMO_RULES } from "@/core/demoData";
import { newestFirst, seededHistory } from "@/core/history";
import { createMarketData } from "@/core/live";
import { snapshot } from "@/core/position";
import { AddMarginSheet } from "./AddMarginSheet";
import { AutoCloseSheet } from "./AutoCloseSheet";
import { ConfirmDialog } from "./ConfirmDialog";
import { BANNER_SPACE_PROPERTY, ConfirmationBanner } from "./ConfirmationBanner";
import { DemoRoot } from "./DemoRoot";
import type { ScriptedMove } from "./feedMode";
import { PositionsScreen } from "./PositionsScreen";
import { TicketScreen } from "./TicketScreen";

/** Add margin chips and preview, Back, confirmation banners, the cancel dialog and activity order. */

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
  window.matchMedia = (query: string) =>
    ({ matches: query.includes("reduced-motion"), media: query, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList;
  window.scrollTo = (() => {}) as typeof window.scrollTo;
  Element.prototype.scrollIntoView = () => {};
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  document.documentElement.style.removeProperty(BANNER_SPACE_PROPERTY);
});

const dogePosition = DEMO_POSITIONS.find((p) => p.id === "demo-doge-long") ?? DEMO_POSITIONS[0]!;
const dogeDanger = snapshot(dogePosition, exact("0.2150"), DEMO_RULES);
const dogeCaution = snapshot(dogePosition, exact("0.2214"), DEMO_RULES);

function renderRoot(move?: ScriptedMove) {
  vi.useFakeTimers();
  render(
    <DemoRoot sendOutcome="sent" addFundsOutcome="added" orderAnswer="filled" closeAnswer="done" marginAnswer="done" feed="frozen" move={move} />,
  );
  act(() => vi.advanceTimersByTime(50));
}
const tap = (name: string | RegExp) => {
  const button = screen.getAllByRole("button", { name }).at(-1);
  if (!button) throw new Error(`No button ${String(name)}`);
  fireEvent.click(button);
  act(() => vi.advanceTimersByTime(600));
};
const keys = (text: string) => {
  for (const key of text) tap(key === "<" ? "Delete" : key);
};
const onHome = () => screen.queryByRole("heading", { name: "Home" }) !== null;

describe("Add margin chips", () => {
  it("shows Clear warning first and Leave Danger second, none chosen, the button waiting for an amount", () => {
    render(<AddMarginSheet open snapshot={dogeDanger} available={DEMO_AVAILABLE} rules={DEMO_RULES} answer="done" onAnswered={() => {}} onAdded={() => {}} onClose={() => {}} />);
    const chips = within(screen.getByRole("group", { name: "Suggested amounts" })).getAllByRole("button");
    expect(chips.map((chip) => chip.textContent)).toEqual(["Clear warning $171", "Leave Danger $27"]);
    expect(chips.map((chip) => chip.getAttribute("aria-pressed"))).toEqual(["false", "false"]);
    expect(chips[0]?.className).toBe(chips[1]?.className);
    expect((screen.getByRole("button", { name: "Add $0" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("Caution offers Clear warning alone", () => {
    render(<AddMarginSheet open snapshot={dogeCaution} available={DEMO_AVAILABLE} rules={DEMO_RULES} answer="done" onAnswered={() => {}} onAdded={() => {}} onClose={() => {}} />);
    const chips = within(screen.getByRole("group", { name: "Suggested amounts" })).getAllByRole("button");
    expect(chips.map((chip) => chip.textContent)).toEqual(["Clear warning $50"]);
  });
});

describe("the preview and Safe's rule", () => {
  const rule = "To clear the warning: at least 5.5% to liquidation and under 45% lost";

  it("Leave Danger $27: the card reads the position after it, with Caution's threshold and no Safe rule", () => {
    render(<AddMarginSheet open snapshot={dogeDanger} available={DEMO_AVAILABLE} rules={DEMO_RULES} answer="done" onAnswered={() => {}} onAdded={() => {}} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Leave Danger $27" }));
    expect(screen.getByText("to liquidation").parentElement?.parentElement?.textContent).toBe("2.9%to liquidationat $0.2087");
    // Said once aloud, with where the position is now.
    expect(screen.getByText("2.9% to liquidation. Liquidation price $0.2087. Caution, under 5% to liquidation. Before, 1.5%.")).toBeTruthy();
    expect(screen.queryByText(rule)).toBeNull();
    // Caution never stands alone on this sheet.
    for (const node of screen.queryAllByText(/Caution/)) expect(node.textContent).toMatch(/Caution( ·|,) under 5%/);
    expect(screen.getByText("8.8X")).toBeTruthy();
    // One row under the card: the card says the state and where liquidation is.
    expect(screen.getAllByRole("term").map((term) => term.textContent)).toEqual(["Leverage"]);
  });

  it("Clear warning $171: its rule under the card, gone once the amount is typed, and no state is called safe", () => {
    render(<AddMarginSheet open snapshot={dogeDanger} available={DEMO_AVAILABLE} rules={DEMO_RULES} answer="done" onAnswered={() => {}} onAdded={() => {}} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Clear warning $171" }));
    expect(screen.getByText(rule)).toBeTruthy();
    expect(screen.queryByText("Safe")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(screen.queryByText(rule)).toBeNull();
  });
});

describe("the Add margin result", () => {
  it("says the dollars stay and the return now uses the larger margin", () => {
    vi.useFakeTimers();
    render(<AddMarginSheet open snapshot={dogeDanger} available={DEMO_AVAILABLE} rules={DEMO_RULES} answer="done" onAnswered={() => {}} onAdded={() => {}} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Leave Danger $27" }));
    fireEvent.click(screen.getByRole("button", { name: "Add $27" }));
    act(() => vi.advanceTimersByTime(1000));
    const title = screen.getByRole("heading", { name: "Margin added" });
    expect(document.getElementById(title.getAttribute("aria-describedby") ?? "")?.textContent).toBe("$27.00 added. Liquidation now $0.2087. PnL in dollars stays the same.");
    expect(document.querySelector("[data-room-back]")?.textContent).toBe("1.5%→to2.9%to liquidationCaution · under 5%");
    expect(screen.getAllByRole("term").map((term) => `${term.textContent} ${term.nextElementSibling?.textContent}`)).toEqual([
      "Margin $200.00 → to $227.00",
      "Leverage 10X → to 8.8X",
      "Liquidation price $0.2118 → to $0.2087",
    ]);
  });
});

describe("Back returns to where the person came from", () => {
  it("Home Caution line, View, position, Back lands on Home", () => {
    renderRoot();
    tap("View DOGE");
    expect(screen.getByRole("button", { name: "Back" })).toBeTruthy();
    tap("Back");
    expect(onHome()).toBe(true);
  });

  it("Home Danger line, Add margin, position, Back lands on Home", () => {
    renderRoot({ symbol: "DOGE-USD", price: "0.2150", afterMs: 0 });
    act(() => vi.advanceTimersByTime(4000));
    tap("Add margin to DOGE");
    tap("Close");
    tap("Back");
    expect(onHome()).toBe(true);
  });

  it("Positions, position, Back lands on Positions", () => {
    renderRoot();
    tap("Positions");
    fireEvent.click(screen.getAllByRole("button", { name: /DOGE-USD/ })[0]!);
    act(() => vi.advanceTimersByTime(600));
    tap("Back");
    expect(screen.getByRole("heading", { level: 1, name: "Positions" })).toBeTruthy();
  });
});

describe("a second and a third SOL long", () => {
  it("counts the open positions in the notice", () => {
    const sol = createMarketData({ source: "demo", seed: 7n }).markets().find((m) => m.symbol === "SOL-USD")!;
    const ticket = (count: number) => (
      <TicketScreen
        market={sol}
        available={DEMO_AVAILABLE}
        initialDirection="long"
        initialLeverage={5}
        onBack={() => {}}
        onAddFunds={() => {}}
        onLeverageChosen={() => {}}
        answer="filled"
        onAnswered={() => {}}
        onOpened={() => {}}
        onDone={() => {}}
        onView={() => {}}
        stale={false}
        openSides={new Map([["SOL-USD:long", count]])}
      />
    );
    const { rerender } = render(ticket(1));
    expect(screen.getByText("This opens a second SOL long.")).toBeTruthy();
    rerender(ticket(2));
    expect(screen.getByText("You have 2 SOL longs. This opens another.")).toBeTruthy();
  });

  it("lists only that position's events in its detail, and the seeded SOL reads 2d ago", () => {
    renderRoot();
    tap("Trade");
    fireEvent.click(within(screen.getByRole("dialog", { name: /Trade/i })).getAllByRole("button", { name: /^SOL/ })[0]!);
    act(() => vi.advanceTimersByTime(600));
    keys("70");
    tap("Review");
    tap(/^Open long/);
    act(() => vi.advanceTimersByTime(2000));
    tap("Done");
    tap("Positions");
    expect(screen.getByText("Entry $182.40 · 2d ago")).toBeTruthy();
    const rows = screen.getAllByRole("button").filter((b) => /SOL-USD/.test(b.textContent ?? "") && /to liquidation/.test(b.textContent ?? ""));
    expect(rows).toHaveLength(2);
    // The new SOL long: only its own open.
    fireEvent.click(rows.find((row) => /Just now/.test(row.textContent ?? ""))!);
    act(() => vi.advanceTimersByTime(600));
    const recent = () => screen.getByRole("heading", { name: "Recent activity" }).parentElement!;
    expect(within(recent()).getAllByText("Opened long")).toHaveLength(1);
    expect(within(recent()).getByText(/Just now/)).toBeTruthy();
    expect(within(recent()).queryByText(/2d ago/)).toBeNull();
    tap("Back");
    // The seeded SOL long: only its own open, 2d ago.
    const seeded = screen.getAllByRole("button").find((b) => /2d ago/.test(b.textContent ?? "") && /SOL-USD/.test(b.textContent ?? ""));
    fireEvent.click(seeded!);
    act(() => vi.advanceTimersByTime(600));
    expect(within(recent()).getAllByText("Opened long")).toHaveLength(1);
    expect(within(recent()).getByText(/2d ago/)).toBeTruthy();
    expect(within(recent()).queryByText(/Just now/)).toBeNull();
  });
});

describe("activity newest first", () => {
  it("Positions history reads 1h, 1d, 2d, 2d, 3d, 4d on the seeded ledger", () => {
    const now = Date.now();
    render(
      <PositionsScreen
        snapshots={[]}
        account={{ available: DEMO_AVAILABLE, marginInPositions: exact("0"), unrealisedPnL: exact("0"), equity: DEMO_AVAILABLE, reservedForOrders: exact("0"), heldWhileChecking: exact("0") }}
        orders={[]}
        history={newestFirst(seededHistory(now))}
        now={now}
        onOpenPosition={() => {}}
        onCancelOrder={() => {}}
        onTab={() => {}}
        onNewTrade={() => {}}
        status={undefined}
      />,
    );
    const times = screen.getAllByText(/^· \d+[hd] ago$/).map((node) => node.textContent?.trim());
    expect(times).toEqual(["· 1h ago", "· 1d ago", "· 2d ago", "· 2d ago", "· 3d ago", "· 4d ago"]);
  });

  it("a new event goes on top in Wallet activity", () => {
    renderRoot();
    tap("Add funds");
    tap("$500");
    tap("Add $500");
    act(() => vi.advanceTimersByTime(2000));
    tap("Wallet");
    const activity = screen.getByRole("heading", { name: /activity/i }).parentElement!;
    const times = within(activity).getAllByText(/(Just now|\d+[hd] ago)$/).map((node) => node.textContent?.replace(/^ · /, ""));
    expect(times[0]).toBe("Just now");
    expect(times).toEqual([...times].sort((a, b) => order(a) - order(b)));
  });
});

/** Minutes since, from the compact time, for an order check. */
function order(text: string | undefined): number {
  if (!text || text === "Just now") return 0;
  const n = Number.parseInt(text, 10);
  return text.includes("d ago") ? n * 1440 : text.includes("h ago") ? n * 60 : n;
}

describe("the confirmation banner", () => {
  it("floats 8 px above the dock, adds scroll space while shown, and is read once", () => {
    vi.useFakeTimers();
    const anchor = document.createElement("ul");
    anchor.setAttribute("data-banner-anchor", "");
    anchor.getBoundingClientRect = () => ({ top: 778 }) as DOMRect;
    document.body.append(anchor);
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 874 });
    const onDone = vi.fn();
    const { container } = render(<ConfirmationBanner confirmation={{ text: "Auto close set.", key: 1 }} onDone={onDone} />);
    act(() => vi.advanceTimersByTime(20));
    const floating = container.firstElementChild as HTMLElement;
    expect(floating.style.bottom).toBe("104px");
    expect(floating.style.top).toBe("");
    expect(document.documentElement.style.getPropertyValue(BANNER_SPACE_PROPERTY)).not.toBe("");
    // One live region carries the line; the drawn line is hidden from the tree, the button is only "Dismiss".
    const regions = screen.getAllByRole("status").filter((node) => node.textContent?.includes("Auto close set."));
    expect(regions).toHaveLength(1);
    expect(screen.getAllByText("Auto close set.").filter((node) => node.closest("[aria-hidden='true']") === null)).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Dismiss" })).toBeTruthy();
    anchor.remove();
  });

  it("takes the scroll space away when it leaves", () => {
    vi.useFakeTimers();
    let shown: { text: string; key: number } | undefined = { text: "$500.00 added.", key: 1 };
    const { rerender } = render(<ConfirmationBanner confirmation={shown} onDone={() => {}} />);
    expect(document.documentElement.style.getPropertyValue(BANNER_SPACE_PROPERTY)).not.toBe("");
    shown = undefined;
    rerender(<ConfirmationBanner confirmation={shown} onDone={() => {}} />);
    expect(document.documentElement.style.getPropertyValue(BANNER_SPACE_PROPERTY)).toBe("");
  });

  it("on the position detail, Auto close set is announced once in the whole page", () => {
    renderRoot();
    tap("Positions");
    fireEvent.click(screen.getAllByRole("button", { name: /SOL-USD/ })[0]!);
    act(() => vi.advanceTimersByTime(600));
    tap("Edit");
    tap("Set");
    const announced = screen.getAllByRole("status").filter((node) => node.textContent?.includes("Auto close set."));
    expect(announced).toHaveLength(1);
  });
});

describe("the cancel dialog", () => {
  it("is an opaque sheet card over the scrim, Keep focused", () => {
    render(<ConfirmDialog open title="Cancel this order?" message="$70.00 margin returns to available." confirmLabel="Cancel order" cancelLabel="Keep" onConfirm={() => {}} onCancel={() => {}} />);
    const card = screen.getByRole("heading", { name: "Cancel this order?" }).parentElement?.parentElement;
    expect(card?.className).toContain("bg-bg-sheet");
    expect(card?.className).not.toContain("glass");
    expect(document.activeElement?.textContent).toBe("Keep");
  });
});

describe("Auto close on the margin now", () => {
  it("TP +50% on DOGE after + $50 is $0.2486, on the $250.00 margin", () => {
    render(
      <AutoCloseSheet
        open
        isLimit={false}
        current={{}}
        basis={{
          direction: "long",
          referencePrice: exact("0.2214"),
          leverage: 10,
          liquidationPrice: exact("0.2060"),
          size: exact("2000"),
          entryPrice: exact("0.2340"),
          margin: exact("250"),
        }}
        onSet={() => {}}
        onClose={() => {}}
      />,
    );
    fireEvent.click(within(screen.getByRole("group", { name: /Take profit return/ })).getByRole("button", { name: "+50%" }));
    expect((screen.getByLabelText(/Take profit price/) as HTMLInputElement).value).toBe("$0.2486");
  });
});

describe("banner details", () => {
  it("announces the same words again on a new confirmation", () => {
    vi.useFakeTimers();
    const { rerender } = render(<ConfirmationBanner confirmation={{ text: "Auto close set.", key: 1 }} onDone={() => {}} />);
    act(() => vi.advanceTimersByTime(20));
    rerender(<ConfirmationBanner confirmation={{ text: "Auto close set.", key: 2 }} onDone={() => {}} />);
    expect(screen.getByRole("status").textContent).toBe("");
    act(() => vi.advanceTimersByTime(20));
    expect(screen.getByRole("status").textContent).toBe("Auto close set.");
  });

  it("leaves no scroll space behind when it unmounts", () => {
    vi.useFakeTimers();
    const { unmount } = render(<ConfirmationBanner confirmation={{ text: "Auto close set.", key: 1 }} onDone={() => {}} />);
    expect(document.documentElement.style.getPropertyValue(BANNER_SPACE_PROPERTY)).not.toBe("");
    unmount();
    expect(document.documentElement.style.getPropertyValue(BANNER_SPACE_PROPERTY)).toBe("");
  });

  it("uses the circle check and the banner material, not the sheet glass", () => {
    vi.useFakeTimers();
    const { container } = render(<ConfirmationBanner confirmation={{ text: "Auto close set.", key: 1 }} onDone={() => {}} />);
    const pill = container.querySelector(".demo-banner");
    expect(pill?.className).toContain("demo-banner-surface");
    expect(pill?.className).not.toContain("demo-glass-card");
    expect(pill?.innerHTML).toContain("circle-check.svg");
  });
});

describe("the before marker on the Add margin track", () => {
  const marker = (container: HTMLElement) => container.querySelector("[data-before-state]");
  it("is grey when the position was in Caution", () => {
    render(<AddMarginSheet open snapshot={dogeCaution} available={DEMO_AVAILABLE} rules={DEMO_RULES} answer="done" onAnswered={() => {}} onAdded={() => {}} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Clear warning $50" }));
    expect(marker(document.body)?.className).toContain("border-text-secondary");
    expect(marker(document.body)?.className).not.toContain("risk-danger");
  });
  it("takes Danger's colour when the position was in Danger", () => {
    render(<AddMarginSheet open snapshot={dogeDanger} available={DEMO_AVAILABLE} rules={DEMO_RULES} answer="done" onAnswered={() => {}} onAdded={() => {}} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Leave Danger $27" }));
    expect(marker(document.body)?.className).toContain("border-risk-danger");
  });
  it("sets the whole Caution label in one line on the card", () => {
    render(<AddMarginSheet open snapshot={dogeDanger} available={DEMO_AVAILABLE} rules={DEMO_RULES} answer="done" onAnswered={() => {}} onAdded={() => {}} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Leave Danger $27" }));
    expect(screen.getByText("Caution · under 5%").className).toContain("text-text-secondary");
  });
});

describe("the second position notice on the ticket", () => {
  it("has no glyph and sits between Size and Auto close", () => {
    const sol = createMarketData({ source: "demo", seed: 7n }).markets().find((m) => m.symbol === "SOL-USD")!;
    render(
      <TicketScreen
        market={sol}
        available={DEMO_AVAILABLE}
        initialDirection="long"
        initialLeverage={5}
        onBack={() => {}}
        onAddFunds={() => {}}
        onLeverageChosen={() => {}}
        answer="filled"
        onAnswered={() => {}}
        onOpened={() => {}}
        onDone={() => {}}
        onView={() => {}}
        stale={false}
        openSides={new Map([["SOL-USD:long", 1]])}
      />,
    );
    const notice = screen.getByText("This opens a second SOL long.");
    expect(notice.querySelector("img, svg, .demo-icon")).toBeNull();
    const order = [...document.querySelectorAll("dt, p[role='status']")].map((n) => n.textContent);
    const at = order.indexOf("This opens a second SOL long.");
    expect(order[at - 1]).toBe("Size");
    expect(order[at + 1]).toBe("Auto close");
  });
});
