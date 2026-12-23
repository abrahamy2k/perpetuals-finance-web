/** A digit of the wide face, as a share of its size. */
const DIGIT = 0.62;

/**
 * The size of a figure that shares its line with something `beside` px wide, in a size container: 44 while it fits, and
 * then less, down to 28. A long figure gives up size, never digits; where not even 28 fits, at the largest text, its
 * line wraps and it stands on its own.
 */
export function fittingSize(figure: string, beside: number): string {
  return `clamp(28px, calc((100cqw - ${beside}px) / ${(figure.length * DIGIT).toFixed(2)}), 44px)`;
}
