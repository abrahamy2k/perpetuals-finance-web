import { Glyph } from "./Glyph";

const TABS = [
  { key: "home", label: "Home", icon: "/app/icons/ui/home.svg" },
  { key: "markets", label: "Markets", icon: "/app/icons/ui/markets.svg" },
  { key: "positions", label: "Positions", icon: "/app/icons/ui/positions.svg" },
  { key: "wallet", label: "Wallet", icon: "/app/icons/ui/wallet.svg" },
] as const;

export type Tab = (typeof TABS)[number]["key"];

/** Tabs whose screens exist in this build. The others show but are not operable. */
const BUILT: readonly Tab[] = ["home", "markets", "positions", "wallet"];

/**
 * Abraham's glass dock (Figma Dock 1572:2631): four tabs in a glass pill and the + button for a new
 * trade. Frost rung of the glass ladder; Reduce Transparency gives the solid surface.
 * Tabs whose screens are not built yet in this build are shown but not operable.
 */
export function Dock({
  selected,
  onTab,
  onNewTrade,
}: {
  readonly selected: Tab;
  readonly onTab: (tab: Tab) => void;
  readonly onNewTrade: () => void;
}) {
  return (
    <nav aria-label="Main" className="demo-dock pointer-events-none sticky bottom-0 z-20 -mt-[112px] flex h-[112px] items-center gap-12 px-16 pt-16 pb-32">
      <div className="demo-scroll-edge pointer-events-auto absolute inset-x-0 -top-32 bottom-0" aria-hidden="true" />
      <ul className="demo-glass pointer-events-auto relative flex h-64 min-w-0 flex-1 items-center rounded-full px-4">
        {TABS.map((tab) => {
          const isSelected = tab.key === selected;
          const isBuilt = BUILT.includes(tab.key);
          return (
            <li key={tab.key} className="relative flex h-64 min-w-0 flex-1">
              {isSelected ? (
                <span
                  aria-hidden="true"
                  className="absolute top-[calc(50%-8px)] left-1/2 h-44 w-56 -translate-x-1/2 -translate-y-1/2 rounded-[22px] bg-brand-accent opacity-[0.28] blur-[7px]"
                />
              ) : null}
              {isBuilt ? (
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
              ) : (
                <button
                  type="button"
                  disabled
                  className="relative flex size-full flex-col items-center justify-center gap-4 rounded-full text-text-secondary-strong"
                >
                  <TabFace icon={tab.icon} label={tab.label} />
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        onClick={onNewTrade}
        aria-label="New trade"
        className="demo-glass pointer-events-auto relative flex size-64 shrink-0 items-center justify-center rounded-full text-text-primary"
      >
        <Glyph icon="/app/icons/ui/plus.svg" />
      </button>
    </nav>
  );
}

function TabFace({ icon, label }: { readonly icon: string; readonly label: string }) {
  return (
    <>
      <Glyph icon={icon} />
      <span className="type-brand-tab-label">{label}</span>
    </>
  );
}
