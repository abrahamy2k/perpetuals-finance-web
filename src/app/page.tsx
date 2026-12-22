import Link from "next/link";
import { SiteChrome } from "@/components/SiteChrome";

const STATUS: ReadonlyArray<{ readonly item: string; readonly state: string; readonly done: boolean }> = [
  { item: "Stack: Next.js, React, TypeScript, Tailwind, self hosted Archivo", state: "In place", done: true },
  { item: "Trading core, tested against the vectors the Swift core uses", state: "In place", done: true },
  { item: "Liquid Glass material study", state: "In place", done: true },
  { item: "Product screens: every flow, from Home to Send, on live prices with simulated money", state: "In place", done: true },
];

export default function HomePage() {
  return (
    <SiteChrome embed={false}>
      <div className="flex max-w-[640px] flex-col gap-32">
        <div className="flex flex-col gap-12">
          <p className="type-wide-label text-text-accent">Web recreation</p>
          <h1 className="type-display-price text-text-primary">Perpetuals Finance on the web</h1>
          <p className="type-body-large text-text-secondary">
            Perpetuals Finance is an iOS app for trading perpetual futures, built in SwiftUI with Apple&apos;s Liquid Glass.
            A native app has no public link, so this site recreates it in the browser. It runs the same trading maths as
            the app and is honest about where the web differs.
          </p>
        </div>

        <section aria-labelledby="status-title" className="flex flex-col gap-12">
          <h2 id="status-title" className="type-wide-label text-text-secondary">
            Status
          </h2>
          <ul className="flex flex-col">
            {STATUS.map(({ item, state, done }) => (
              <li
                key={item}
                className="flex min-h-64 items-center justify-between gap-16 border-b border-border-subtle py-12"
              >
                <span className="type-body-default text-text-primary">{item}</span>
                <span className={`type-label-chip shrink-0 ${done ? "text-text-accent" : "text-text-secondary"}`}>{state}</span>
              </li>
            ))}
          </ul>
        </section>

        <Link
          href="/demo"
          className="type-brand-button inline-flex min-h-44 items-center justify-center self-start rounded-full bg-fill-primary px-24 text-text-primary transition-colors duration-150 ease-out hover:bg-fill-primary-pressed"
        >
          Open the demo
        </Link>

        <Link
          href="/lab/glass"
          className="type-brand-button inline-flex min-h-44 items-center justify-center self-start rounded-full bg-fill-primary px-24 text-text-primary transition-colors duration-150 ease-out hover:bg-fill-primary-pressed"
        >
          Open the glass study
        </Link>
      </div>
    </SiteChrome>
  );
}
