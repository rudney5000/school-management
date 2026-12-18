/**
 * A school's colour, and what the interface derives from it so that it stays readable:
 * the text on a button, the colour of a link on a card, the hover, the end of the gradient.
 * Pure functions, no DOM: `applyBrand` is the only one that touches the page.
 */

export type Mode = 'light' | 'dark';

export interface Brand {
  /** Buttons, the sidebar, tinted backgrounds. */
  brand: string;
  /** The end of the sidebar gradient. */
  brandEnd: string;
  brandHover: string;
  /** The text on a surface of the brand colour. */
  brandForeground: string;
  /** The brand as text or an icon on a card: darkened (light) or lightened (dark) to be read. */
  brandInk: string;
}

/** The colour of a card, where text and controls have to be read. */
const SURFACE: Record<Mode, string> = { light: '#ffffff', dark: '#18181b' };
const DARK_TEXT = '#111827';
const WHITE = '#ffffff';

/** WCAG: 3:1 for a control against its background, 4.5:1 for text. */
const CONTROL_CONTRAST = 3;
const TEXT_CONTRAST = 4.5;

const HEX = /^#[0-9a-fA-F]{6}$/;

export const isHexColor = (value: string): boolean => HEX.test(value);

/** `#abc`, `abc`, `#aabbcc` or `AABBCC` as `#aabbcc`; null when it is none of them. */
export function normalizeHex(input: string): string | null {
  const raw = input.trim().replace(/^#/, '').toLowerCase();
  if (/^[0-9a-f]{3}$/.test(raw)) return `#${[...raw].map((c) => c + c).join('')}`;
  if (/^[0-9a-f]{6}$/.test(raw)) return `#${raw}`;
  return null;
}

type Rgb = [number, number, number];
type Hsl = [number, number, number];

function toRgb(hex: string): Rgb {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
}

function toHex([r, g, b]: Rgb): string {
  const part = (n: number) =>
    Math.round(Math.min(255, Math.max(0, n)))
      .toString(16)
      .padStart(2, '0');
  return `#${part(r)}${part(g)}${part(b)}`;
}

function rgbToHsl([r, g, b]: Rgb): Hsl {
  const [rn, gn, bn] = [r / 255, g / 255, b / 255];
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb([h, s, l]: Hsl): Rgb {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const hue = (((h % 360) + 360) % 360) / 360;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const channel = (t: number) => {
    const x = t < 0 ? t + 1 : t > 1 ? t - 1 : t;
    if (x < 1 / 6) return p + (q - p) * 6 * x;
    if (x < 1 / 2) return q;
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
    return p;
  };
  return [channel(hue + 1 / 3) * 255, channel(hue) * 255, channel(hue - 1 / 3) * 255];
}

function luminance(hex: string): number {
  const [r, g, b] = toRgb(hex).map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, from 1 to 21. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Moves the lightness of `hex` away from the surface (darker on a light surface, lighter on a
 * dark one) until it reaches `target` contrast; a colour that already does is returned as is.
 */
function readableOn(hex: string, surface: string, target: number, mode: Mode): string {
  let current = hex;
  const [h, s, l] = rgbToHsl(toRgb(hex));
  const step = mode === 'light' ? -0.01 : 0.01;
  for (let lightness = l; contrast(current, surface) < target; ) {
    lightness += step;
    if (lightness <= 0 || lightness >= 1) return toHex(hslToRgb([h, s, lightness <= 0 ? 0 : 1]));
    current = toHex(hslToRgb([h, s, lightness]));
  }
  return current;
}

function darken(hex: string, amount: number): string {
  const [h, s, l] = rgbToHsl(toRgb(hex));
  return toHex(hslToRgb([h, s, Math.max(0, l - amount)]));
}

/** What the interface reads for a school's colour, in light or dark mode. */
export function deriveBrand(hex: string, mode: Mode): Brand {
  const surface = SURFACE[mode];
  const chosen = hex.toLowerCase();
  // A control must stand out of the card it sits on, whatever the school picked.
  const brand = readableOn(chosen, surface, CONTROL_CONTRAST, mode);
  const [h, s, l] = rgbToHsl(toRgb(brand));
  // Close to the colour, a little deeper: a wider hue shift turns a yellow into an olive green.
  const brandEnd = toHex(hslToRgb([h + 12, s, Math.max(0.12, l - 0.08)]));
  const foreground = contrast(brand, WHITE) >= contrast(brand, DARK_TEXT) ? WHITE : DARK_TEXT;

  return {
    brand,
    brandEnd,
    brandHover: darken(brand, 0.07),
    brandForeground: foreground,
    brandInk: readableOn(chosen, surface, TEXT_CONTRAST, mode),
  };
}

/** True when the colour had to be moved to stay readable: the card says so. */
export function isAdjusted(hex: string, mode: Mode): boolean {
  const brand = deriveBrand(hex, mode);
  return brand.brand !== hex.toLowerCase() || brand.brandInk !== hex.toLowerCase();
}

/** The CSS variables of a derived brand, as they are set on <html> or on a preview. */
export function brandVariables(brand: Brand): Record<string, string> {
  return {
    '--brand': brand.brand,
    '--brand-end': brand.brandEnd,
    '--brand-hover': brand.brandHover,
    '--brand-foreground': brand.brandForeground,
    '--brand-ink': brand.brandInk,
  };
}

const NAMES = Object.keys(brandVariables({} as Brand));

/** Sets a school's colour on the page, or puts the default back when there is none. */
export function applyBrand(hex: string | null | undefined, mode: Mode): void {
  const root = document.documentElement;
  if (!hex || !isHexColor(hex)) {
    NAMES.forEach((name) => root.style.removeProperty(name));
    return;
  }
  Object.entries(brandVariables(deriveBrand(hex, mode))).forEach(([name, value]) =>
    root.style.setProperty(name, value),
  );
}
