const TABS = [
  { key: "home", label: "Home", icon: "/app/icons/ui/home.svg" },
  { key: "markets", label: "Markets", icon: "/app/icons/ui/markets.svg" },
  { key: "positions", label: "Positions", icon: "/app/icons/ui/positions.svg" },
  { key: "wallet", label: "Wallet", icon: "/app/icons/ui/wallet.svg" },
] as const;

type Tab = (typeof TABS)[number]["key"];

/**
 * Abraham's glass dock (Figma Dock 1572:2631): four tabs in a glass pill and the + button for a new
 * trade. Frost rung of the glass ladder; Reduce Transparency gives the solid surface.
 * Tabs whose screens are not built yet in this build are shown but not operable.
 */
export function Dock({ selected, built }: { readonly selected: Tab; readonly built: readonly Tab[] }) {
  return (
    <nav aria-label="Main" className="demo-dock pointer-events-none sticky bottom-0 z-20 -mt-[112px] flex h-[112px] items-center gap-12 px-16 pt-16 pb-32">
      <div className="demo-scroll-edge absolute inset-x-0 -top-32 bottom-0" aria-hidden="true" />
      <ul className="demo-glass pointer-events-auto relative flex h-64 min-w-0 flex-1 items-center rounded-full px-4">
        {TABS.map((tab) => {
          const isSelected = tab.key === selected;
          const isBuilt = built.includes(tab.key);
          return (
            <li key={tab.key} className="relative flex h-64 min-w-0 flex-1">
              {isSelected ? (
                <span
                  aria-hidden="true"
                  className="absolute top-[calc(50%-8px)] left-1/2 h-44 w-56 -translate-x-1/2 -translate-y-1/2 rounded-[22px] bg-brand-accent opacity-[0.28] blur-[7px]"
                />
              ) : null}
              {isBuilt ? (
                <a
                  href="/demo"
                  aria-current={isSelected ? "page" : undefined}
                  className={`relative flex size-full flex-col items-center justify-center gap-4 rounded-full ${
                    isSelected ? "text-brand-accent-soft" : "text-text-secondary-strong"
                  }`}
                >
                  <TabFace icon={tab.icon} label={tab.label} />
                </a>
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
        disabled
        aria-label="New trade"
        className="demo-glass pointer-events-auto relative flex size-64 shrink-0 items-center justify-center rounded-full text-text-primary"
      >
        <Glyph icon="/app/icons/ui/plus.svg" />
      </button>
    </nav>
  );
}

function Glyph({ icon }: { readonly icon: string }) {
  return <span className="demo-icon size-24" style={{ maskImage: `url(${icon})`, WebkitMaskImage: `url(${icon})` }} aria-hidden="true" />;
}

function TabFace({ icon, label }: { readonly icon: string; readonly label: string }) {
  return (
    <>
      <Glyph icon={icon} />
      <span className="type-brand-tab-label">{label}</span>
    </>
  );
}
