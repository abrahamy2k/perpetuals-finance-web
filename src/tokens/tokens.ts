/**
 * Design tokens. Values come from the Figma variables (collections Primitives,
 * Color, Spacing and Radius) and match the Swift
 * token files one to one. Do not edit a value here without changing Figma first.
 * `src/app/globals.css` declares the same values as CSS custom properties;
 * `tokens.test.ts` fails when the two drift apart.
 */

export interface Rgba {
  readonly hex: string;
  readonly alpha: number;
}

const rgba = (hex: string, alpha = 1): Rgba => ({ hex, alpha });

export const palette = {
  ink950: rgba("#020F1A"),
  ink900: rgba("#071824"),
  ink800: rgba("#0E2332"),
  ink700: rgba("#183040"),
  ink600: rgba("#2A4252"),
  teal700: rgba("#005F67"),
  teal600: rgba("#007A84"),
  teal500: rgba("#0098A3"),
  teal400: rgba("#2FC2CD"),
  teal300: rgba("#8BE3E9"),
  green500: rgba("#12A866"),
  green400: rgba("#2BD98A"),
  /** `color/text/gain` in Brand v4 (Levels): brighter on the grainy field. */
  green300: rgba("#0FDE7D"),
  red500: rgba("#D93A42"),
  red400: rgba("#FF6168"),
  amber400: rgba("#FFB547"),
  /** Heat risk family (Brand v4). Only Danger takes a hue: `color/risk/danger` is heat/500. */
  heat200: rgba("#FFE8A0"),
  heat300: rgba("#FFD84D"),
  heat400: rgba("#FF8457"),
  heat500: rgba("#FF6A2B"),
  white100: rgba("#FFFFFF"),
  whiteA85: rgba("#FFFFFF", 0.85),
  whiteA72: rgba("#FFFFFF", 0.72),
  whiteA64: rgba("#FFFFFF", 0.64),
  whiteA50: rgba("#FFFFFF", 0.5),
  whiteA24: rgba("#FFFFFF", 0.24),
  whiteA14: rgba("#FFFFFF", 0.14),
  whiteA08: rgba("#FFFFFF", 0.08),
  blackA40: rgba("#000000", 0.4),
  whiteA06: rgba("#FFFFFF", 0.06),
  inkA28: rgba("#020F1A", 0.28),
  slate700: rgba("#25313A"),
} as const;

/** Semantic colours, named as the Figma variables (`color/bg/canvas` becomes `bg-canvas`). */
export const color = {
  "bg-canvas": palette.ink950,
  "bg-raised": palette.ink900,
  "bg-sheet": palette.ink800,
  "bg-scrim": palette.blackA40,
  "surface-glass": palette.whiteA08,
  "surface-glass-strong": palette.whiteA14,
  "border-subtle": palette.whiteA08,
  "border-glass": palette.whiteA14,
  "border-strong": palette.whiteA24,
  "text-primary": palette.white100,
  "text-secondary": palette.whiteA64,
  "text-muted": palette.whiteA50,
  "text-accent": palette.teal400,
  "text-gain": palette.green300,
  "text-secondary-strong": palette.whiteA72,
  "surface-tint-strong-opaque": palette.slate700,
  "brand-accent": palette.teal400,
  "brand-accent-soft": palette.teal300,
  "glass-tint": palette.inkA28,
  "glass-wash": palette.whiteA06,
  "glass-rim-side": palette.whiteA14,
  "text-loss": palette.red400,
  "text-warning": palette.amber400,
  "fill-primary": palette.teal600,
  "fill-primary-pressed": palette.teal700,
  "fill-long": palette.green500,
  "fill-short": palette.red500,
  /** Safe and Caution carry no hue: Caution is the grey word only. */
  "risk-safe": palette.whiteA64,
  "risk-caution": palette.whiteA64,
  "risk-danger": palette.heat500,
  "risk-track": palette.whiteA14,
  "risk-tick": palette.whiteA64,
  "icon-primary": palette.white100,
  "icon-secondary": palette.whiteA64,
  "keypad-letters": palette.whiteA85,
} as const;

export type ColorToken = keyof typeof color;

/** `space/2` to `space/48`, in pixels (points on iOS). */
export const spacing = [2, 4, 8, 12, 16, 20, 24, 32, 40, 48] as const;

/** Corner radii in pixels. `full` means a capsule or a circle. */
export const radius = { sm: 8, md: 12, lg: 16, xl: 24, sheet: 32, full: 999 } as const;

export interface TextStyle {
  readonly size: number;
  readonly lineHeight: number;
  /** Archivo `wdth`, 62 to 125. */
  readonly width: number;
  /** Archivo `wght`, 100 to 900. */
  readonly weight: number;
  /** Letter spacing as a percentage of the size. */
  readonly trackingPercent: number;
  readonly uppercase: boolean;
  readonly tabular: boolean;
}

const style = (
  size: number,
  lineHeight: number,
  width: number,
  weight: number,
  options: { trackingPercent?: number; uppercase?: boolean; tabular?: boolean } = {},
): TextStyle => ({
  size,
  lineHeight,
  width,
  weight,
  trackingPercent: options.trackingPercent ?? 0,
  uppercase: options.uppercase ?? false,
  tabular: options.tabular ?? false,
});

/** The text styles, all Archivo. Display type never exceeds 64px. */
export const textStyles = {
  "display-amount": style(56, 60, 112, 600, { trackingPercent: -2, tabular: true }),
  "display-balance": style(40, 44, 112, 600, { trackingPercent: -2, tabular: true }),
  "display-price": style(32, 36, 110, 600, { trackingPercent: -1.5, tabular: true }),
  "title-screen": style(17, 22, 125, 700, { trackingPercent: 6, uppercase: true }),
  "title-section": style(13, 16, 125, 650, { trackingPercent: 8, uppercase: true }),
  "title-sheet": style(17, 22, 112, 600),
  /* The title of a tab's own screen: Markets, Positions, Wallet. */
  "title-level-one": style(28, 34, 125, 550, { trackingPercent: -1.5 }),
  "label-ticker": style(16, 20, 115, 650, { trackingPercent: 2 }),
  "label-button": style(15, 20, 118, 650, { trackingPercent: 4, uppercase: true }),
  "label-chip": style(13, 16, 110, 550, { tabular: true }),
  "body-large": style(17, 24, 100, 400),
  "body-default": style(15, 20, 100, 400),
  "body-strong": style(15, 20, 100, 600),
  "numeric-default": style(15, 20, 104, 550, { tabular: true }),
  "numeric-small": style(13, 16, 104, 550, { tabular: true }),
  "caption-default": style(13, 18, 100, 400),
  "caption-legal": style(12, 16, 100, 400),
  /* Direction C (brand alignment): wide is what you read, normal width is what you press. */
  "wide-balance": style(44, 52, 125, 480, { tabular: true }),
  /* A card's headline: the distance to liquidation on Positions. */
  "wide-figure": style(28, 32, 125, 480, { trackingPercent: -1, tabular: true }),
  "wide-section": style(16, 20, 125, 550, { trackingPercent: 5 }),
  "wide-banner": style(17, 22, 125, 550, { trackingPercent: 0.6 }),
  "wide-ticker": style(16, 20, 125, 550, { trackingPercent: 1.25 }),
  "wide-card-title": style(14, 18, 125, 550, { trackingPercent: 0.7 }),
  "wide-price": style(15, 20, 125, 480, { tabular: true }),
  "wide-change": style(12, 16, 125, 480, { trackingPercent: 0.8, tabular: true }),
  "wide-label": style(14, 18, 125, 450, { trackingPercent: 1.1 }),
  "wide-caption": style(13, 16, 125, 450, { trackingPercent: 1.2 }),
  "label-tag": style(11, 14, 125, 600, { trackingPercent: 1.8 }),
  "brand-tab-label": style(11, 12, 100, 600),
  "brand-button": style(17, 22, 100, 700),
  "brand-link": style(15, 20, 100, 600),
  /* The letters under a keypad digit, 1.5px apart. */
  "keypad-letters": style(10, 12, 100, 600, { trackingPercent: 15 }),
} as const satisfies Record<string, TextStyle>;

export type TextStyleToken = keyof typeof textStyles;

/**
 * Ambient backgrounds:
 * one radial glow from the top of the screen fading to the canvas.
 */
export const ambient = {
  neutral: { color: palette.teal700, maxAlpha: 0.24 },
  caution: { color: palette.amber400, maxAlpha: 0.16 },
  danger: { color: palette.red400, maxAlpha: 0.16 },
} as const;

export type AmbientToken = keyof typeof ambient;

/** `#RRGGBB` and alpha as a CSS colour. */
export function cssColor(value: Rgba): string {
  if (value.alpha === 1) return value.hex.toLowerCase();
  const n = Number.parseInt(value.hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${value.alpha})`;
}

/** Normalised red, green and blue channels, 0 to 1, for shaders and canvas work. */
export function channels(value: Rgba): readonly [number, number, number] {
  const n = Number.parseInt(value.hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
