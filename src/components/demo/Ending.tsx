"use client";

import Image from "next/image";
import type { ReactNode } from "react";
import { useId, useLayoutEffect, useRef } from "react";
import type { EndingWords } from "./endings";
import { fittingSize } from "./fittingSize";
import { wholeFigure } from "./Sheet";
import { isInFront } from "./sheetStack";

/** The grain field of a full screen (bg1), as Home has it. */
export function EndingField({ className = "" }: { readonly className?: string }) {
  return (
    <div aria-hidden="true" className={`pointer-events-none absolute inset-0 -z-10 bg-bg-canvas ${className}`}>
      <div className="demo-field absolute inset-x-0 top-0 h-[650px]">
        <Image src="/app/bg-home-top.png" alt="" width={402} height={650} className="absolute top-0 left-0 w-full" />
      </div>
    </div>
  );
}

const TONES = { gain: "text-text-gain", loss: "text-text-loss", plain: "text-text-primary", quiet: "text-text-secondary" } as const;

function EndingFigure({ figure, tone, lines }: Pick<EndingWords, "figure" | "tone" | "lines">) {
  return (
    <div className="@container">
      <p className="flex flex-wrap items-center gap-x-12">
        <span className={`type-wide-balance whitespace-nowrap ${TONES[tone]}`} style={{ fontSize: fittingSize(figure, 0) }}>
          {figure}
        </span>
        <span className="type-wide-caption flex flex-col text-text-secondary">
          {lines.map((line) => (
            <span key={line}>{line}</span>
          ))}
        </span>
      </p>
    </div>
  );
}

/**
 * How everything ends, one layout: the title, one figure with its two lines, a hairline and the rows. No check and no
 * sentence. The title takes the focus, with what the figure says as its description, so a screen reader hears both, once.
 */
export function EndingContent({
  words,
  as: Title = "h2",
  titleId,
  reading,
  said,
  className = "",
  rowsClass = "",
}: {
  readonly words: Omit<EndingWords, "figure" | "tone" | "lines"> & Partial<EndingWords>;
  /** The title of a screen is `h1`; of a sheet that became this, `h2`. */
  readonly as?: "h1" | "h2";
  readonly titleId?: string | undefined;
  /** In place of the figure: the distance of a position that has opened. */
  readonly reading?: ReactNode;
  readonly said?: string | undefined;
  readonly className?: string;
  readonly rowsClass?: string;
}) {
  const { title, figure, tone = "plain", lines = ["", ""], rows, notes = [] } = words;
  const heading = useRef<HTMLHeadingElement>(null);
  const description = useId();
  useLayoutEffect(() => {
    if (isInFront(heading.current)) heading.current?.focus({ preventScroll: true });
  }, [title]);
  return (
    <div className={`flex shrink-0 grow flex-col gap-32 px-16 pt-[68px] pb-24 ${className}`}>
      <Title ref={heading} id={titleId} tabIndex={-1} aria-describedby={description} className="type-title-level-one text-text-primary">
        {title}
      </Title>
      <span id={description} hidden>
        {said ?? `${figure ?? ""}, ${lines.join(" ")}`}
      </span>
      {reading ?? (figure === undefined ? null : <EndingFigure figure={figure} tone={tone} lines={lines} />)}
      <div className={`flex flex-col gap-16 border-t border-border-subtle pt-24 ${rowsClass}`}>
        {rows.length > 0 ? (
          <dl className="flex flex-col gap-16">
            {rows.map(([term, detail]) => (
              <div key={term} className="flex flex-wrap items-center justify-between gap-x-16">
                <dt className="type-wide-label text-text-secondary">{term}</dt>
                <dd className={`type-wide-label text-right text-text-primary max-[240px]:text-left ${wholeFigure(detail)}`}>{detail}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {notes.map((note) => (
          <p key={note} className={rows.length > 0 ? "type-wide-caption text-text-secondary" : "type-wide-label whitespace-pre-line text-text-primary"}>
            {note}
          </p>
        ))}
      </div>
    </div>
  );
}

export interface EndingAction {
  readonly label: string;
  readonly onClick: () => void;
}

/** The buttons of an ending: at the foot of the screen whatever its height, with the rest passing under them. */
export function EndingActions({ done, primary, className = "" }: { readonly done: EndingAction; readonly primary?: EndingAction | undefined; readonly className?: string }) {
  return (
    <div className={`demo-ending-foot sticky bottom-0 flex shrink-0 gap-12 px-16 pt-24 pb-32 ${className}`}>
      <button key="done" type="button" onClick={done.onClick} className="demo-glass type-brand-button h-[50px] flex-1 rounded-full text-text-primary">
        {done.label}
      </button>
      {primary ? (
        <button
          key={primary.label}
          type="button"
          onClick={primary.onClick}
          className="type-brand-button h-[50px] flex-1 rounded-full bg-fill-primary text-text-primary hover:bg-fill-primary-pressed"
        >
          {primary.label}
        </button>
      ) : null}
    </div>
  );
}

/** An ending in the place of the sheet that asked for it. On a short screen it scrolls. */
export function EndingScreen({ children, ground, ...section }: { readonly children: ReactNode; readonly ground?: string } & Omit<React.ComponentPropsWithRef<"section">, "className">) {
  return (
    <section {...section} className="demo-outcome relative isolate mx-auto flex h-full w-full max-w-[402px] flex-col overflow-hidden">
      <EndingField {...(ground ? { className: ground } : {})} />
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</div>
    </section>
  );
}
