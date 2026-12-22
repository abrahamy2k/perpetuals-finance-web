import Link from "next/link";
import type { ReactNode } from "react";

interface SiteChromeProps {
  readonly embed: boolean;
  readonly children: ReactNode;
}

/** Header and footer for the standalone site. Embedded routes render the content alone. */
export function SiteChrome({ embed, children }: SiteChromeProps) {
  if (embed) {
    return <main className="mx-auto w-full max-w-[1200px] px-16 py-16">{children}</main>;
  }
  return (
    <>
      <header className="mx-auto flex w-full max-w-[1200px] items-center justify-between gap-16 px-16 pt-24 lg:px-32">
        <Link href="/" className="type-wide-card-title rounded-[var(--radius-sm)] text-text-primary">
          Perpetuals <span className="text-text-secondary">Finance</span>
        </Link>
        <p className="type-caption-default text-text-secondary">Web recreation of the native iOS app</p>
      </header>
      <main className="mx-auto w-full max-w-[1200px] px-16 py-32 lg:px-32 lg:py-48">{children}</main>
      <footer className="type-caption-legal mx-auto w-full max-w-[1200px] px-16 pb-32 text-text-secondary lg:px-32">
        <p>The demo runs on live prices; money, orders and positions are simulated. The studies use demo data. Archivo is used under the SIL Open Font License 1.1.</p>
      </footer>
    </>
  );
}
