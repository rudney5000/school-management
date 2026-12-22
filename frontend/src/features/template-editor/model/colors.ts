import { contrast } from '@shared/lib/brand';

/**
 * What a page is printed with, from the colour of its theme. The same rules as the PDF engine
 * (packages/documents, engine/colors.ts), so the page on screen reads like the PDF.
 */

const WHITE = '#ffffff';
const INK = '#1a1a1a';

/** White or dark, whichever reads better on this fill. */
export const readableOn = (fill: string): string =>
  contrast(fill, WHITE) >= contrast(fill, INK) ? WHITE : INK;

/** The colour as text on white paper: darkened step by step until it reads (4.5:1). */
export function inkOf(color: string): string {
  let current = color;
  for (let step = 0; step < 20 && contrast(current, WHITE) < 4.5; step++) {
    const darker = [1, 3, 5].map((at) =>
      Math.round(parseInt(current.slice(at, at + 2), 16) * 0.9)
        .toString(16)
        .padStart(2, '0'),
    );
    current = `#${darker.join('')}`;
  }
  return current;
}

export interface PageColors {
  /** Fills: the band of a header, the head of a table. */
  primary: string;
  /** The same colour as text. */
  primaryText: string;
  /** Text that sits on a fill. */
  onPrimary: string;
}

export const pageColors = (primary: string): PageColors => ({
  primary,
  primaryText: inkOf(primary),
  onPrimary: readableOn(primary),
});
