import { SAVED_DAY } from "@/core/live";

/**
 * The one demo label on a product screen: example prices, chosen because live ones did not answer. It is the
 * first line under the title while they last, with the way back.
 */
export function ExampleNote({ onRestart, className = "" }: { readonly onRestart: () => void; readonly className?: string }) {
  return (
    <div role="note" className={`demo-note flex flex-col items-start rounded-[16px] px-16 pt-12 ${className}`}>
      <p className="type-wide-caption text-text-primary">Example prices from {SAVED_DAY}, not the market.</p>
      <button type="button" onClick={onRestart} className="type-brand-link min-h-44 text-brand-accent-soft">
        Restart with live prices
      </button>
    </div>
  );
}
