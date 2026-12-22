/** Colours of a school are chosen by people, so what is printed on them has to stay readable. */

const HEX = /^#[0-9a-f]{6}$/i;

export const isHexColor = (value: unknown): value is string =>
  typeof value === 'string' && HEX.test(value);

const channel = (hex: string, at: number) => {
  const value = parseInt(hex.slice(at, at + 2), 16) / 255;
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
};

const luminance = (hex: string) =>
  0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);

/** WCAG contrast ratio between two colours, from 1 to 21. */
export function contrastOf(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

const WHITE = '#ffffff';
const INK = '#1a1a1a';

/** White or dark, whichever reads better on this fill. */
export const readableOn = (fill: string): string =>
  contrastOf(fill, WHITE) >= contrastOf(fill, INK) ? WHITE : INK;

/** The colour as text on white paper: darkened step by step until it reads (4.5:1). */
export function inkOf(color: string): string {
  let current = color;
  for (let step = 0; step < 20 && contrastOf(current, WHITE) < 4.5; step++) {
    const darker = [1, 3, 5].map((at) =>
      Math.round(parseInt(current.slice(at, at + 2), 16) * 0.9)
        .toString(16)
        .padStart(2, '0'),
    );
    current = `#${darker.join('')}`;
  }
  return current;
}
