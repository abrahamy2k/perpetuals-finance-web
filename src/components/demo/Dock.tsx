import type { EnterProps } from "./entrance";
import { FieldSlice } from "./Field";
import { Glyph } from "./Glyph";

const TABS = [
  { key: "home", label: "Home", icon: "/app/icons/ui/home.svg" },
  { key: "markets", label: "Markets", icon: "/app/icons/ui/markets.svg" },
  { key: "positions", label: "Positions", icon: "/app/icons/ui/stack-2.svg" },
  { key: "wallet", label: "Wallet", icon: "/app/icons/ui/wallet.svg" },
] as const;

export type Tab = (typeof TABS)[number]["key"];

/**
 * The glass dock: four tabs in a glass pill and the Trade button, with the icon and the name Home's own Trade
 * action has: one action, one icon. The plus means Add funds, nowhere else. Frost rung of the glass ladder; Reduce Transparency gives the solid surface.
 */
export function Dock({
  selected,
  onTab,
  onNewTrade,
  enter,
}: {
  readonly selected: Tab;
  readonly onTab: (tab: Tab) => void;
  readonly onNewTrade: () => void;
  /** Its turn in Home's entrance from the splash, when that is playing. */
  readonly enter?: EnterProps | undefined;
}) {
  return (
    <nav aria-label="Main" className="demo-dock pointer-events-none sticky bottom-0 z-20 -mt-[112px] flex h-[112px] items-center gap-12 px-16 pt-16 pb-32">
      {/* The fade is there from the first frame, under rows that are already lit: only what stands on it comes in. */}
      <FieldSlice at="dock" className="pointer-events-auto inset-x-0 -top-32 bottom-0" />
      <ul data-banner-anchor {...enter} className="demo-glass pointer-events-auto relative flex h-64 min-w-0 flex-1 items-center rounded-full px-4 max-[230px]:px-0">
        {TABS.map((tab) => {
          const isSelected = tab.key === selected;
          return (
            <li key={tab.key} className="relative flex h-64 min-w-0 flex-1">
              {isSelected ? (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-[calc(50%-8px)] left-1/2 max-[300px]:top-1/2 h-44 w-56 -translate-x-1/2 -translate-y-1/2 rounded-[22px] bg-brand-accent opacity-[0.28] blur-[7px]"
                />
              ) : null}
              <button
                type="button"
                onClick={() => onTab(tab.key)}
                aria-current={isSelected ? "page" : undefined}
                className={`relative flex size-full flex-col items-center justify-center gap-4 rounded-full ${
                  isSelected ? "text-brand-accent-soft" : "text-text-secondary-strong"
                }`}
              >
                <TabFace icon={tab.icon} label={tab.label} />
              </button>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        {...enter}
        onClick={onNewTrade}
        aria-label="Trade"
        className="demo-glass pointer-events-auto relative flex size-64 max-[230px]:size-48 shrink-0 items-center justify-center rounded-full text-text-primary"
      >
        <Glyph icon="/app/icons/ui/trade.svg" />
      </button>
    </nav>
  );
}

function TabFace({ icon, label }: { readonly icon: string; readonly label: string }) {
  return (
    <>
      <Glyph icon={icon} />
      {/* Four names do not fit in a bar this narrow, at the largest text: they are still its names for a screen reader. */}
      <span className="type-brand-tab-label max-[300px]:sr-only">{label}</span>
    </>
  );
}
