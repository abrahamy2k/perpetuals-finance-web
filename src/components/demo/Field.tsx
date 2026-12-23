import Image from "next/image";
import { coversFoot } from "./frame";

/** The light of the field: one image and one strength everywhere, because any text can stop on any part of it. */
function FieldLight() {
  // Asked for with the page and not ahead of the splash; it is already there when the splash leaves.
  return <Image src="/app/bg-home-top.png" alt="" width={402} height={650} loading="eager" className="demo-field-light" />;
}

/**
 * The field behind every screen. There is one, outside everything that scrolls: it fills the viewport, or the column
 * from 1100 px, and stands still while the screens pass over it and change.
 */
export function Field() {
  return (
    <div aria-hidden="true" data-field="" className="demo-field">
      <FieldLight />
    </div>
  );
}

/**
 * The same light again, in the same place, over what scrolls: content fades into the field and not into a dark band.
 * `at` is the edge it covers, or the whole of it, for an ending. Its parent places it, and stands on it.
 */
export function FieldSlice({ at, className = "inset-0 -z-10" }: { readonly at: "top" | "dock" | "foot" | "whole"; readonly className?: string }) {
  return (
    <span ref={at === "dock" || at === "foot" ? coversFoot : undefined} aria-hidden="true" data-field-slice={at} className={`demo-field-slice absolute ${className}`}>
      <FieldLight />
    </span>
  );
}
