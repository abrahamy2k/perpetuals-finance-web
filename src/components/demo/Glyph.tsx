/** A UI icon from public/app/icons, drawn in the text colour through a mask so any icon file can be swapped in. */
export function Glyph({ icon, size = 24, className = "" }: { readonly icon: string; readonly size?: number; readonly className?: string }) {
  return (
    <span
      className={`demo-icon ${className}`}
      style={{ width: size, height: size, maskImage: `url(${icon})`, WebkitMaskImage: `url(${icon})` }}
      aria-hidden="true"
    />
  );
}
