import { DocumentError } from '../errors';
import { isHexColor, inkOf, readableOn } from '../engine/colors';
import { assetIdOf, SCHOOL_LOGO, type Layout } from '../engine/layout';
import { interpolate } from '../engine/variables';

export interface AssetFile {
  data: Uint8Array;
  mime: string;
}

/** Everything a block needs to draw itself. */
export interface RenderContext {
  layout: Layout;
  colors: {
    text: string;
    /** Fills: the band of a header, the head of a table. */
    primary: string;
    /** The same colour as text on white paper, darkened if it would not read. */
    primaryText: string;
    /** Text that sits on a `primary` fill. */
    onPrimary: string;
    accent: string;
    muted: string;
    white: string;
    border: string;
    rowAlt: string;
  };
  /** Replaces the `{{variables}}` of a template text. */
  t: (text: string) => string;
  /** Raw payload value, for blocks that read structured data (grades table). */
  value: (path: string) => unknown;
  asset: (ref: string) => { data: Buffer; format: 'png' | 'jpg' };
  /** The logo of the issuing campus, or undefined when it has none. */
  schoolLogo: () => { data: Buffer; format: 'png' | 'jpg' } | undefined;
  qrDataUrl: string;
  /** Previews show empty fields as yellow zones; issued documents never do. */
  draft: boolean;
}

export const MM = 72 / 25.4;

/** Width and height of a page in points, as the PDF is drawn. */
export function pageDimensions(page: { size: 'A4' | 'A5'; orientation: 'portrait' | 'landscape' }) {
  const [short, long] = page.size === 'A5' ? [419.53, 595.28] : [595.28, 841.89];
  return page.orientation === 'landscape'
    ? { width: long, height: short }
    : { width: short, height: long };
}
export const mm = (value: number) => value * MM;

const FORMATS: Record<string, 'png' | 'jpg'> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
};

export function createContext(input: {
  layout: Layout;
  variables: Record<string, unknown>;
  assets: ReadonlyMap<string, AssetFile>;
  qrDataUrl: string;
  draft?: boolean;
}): RenderContext {
  const { layout, variables, assets } = input;
  const own = (variables.school as { color?: unknown } | undefined)?.color;
  const primary = layout.theme.schoolColor && isHexColor(own) ? own : layout.theme.primary;
  const image = (file: AssetFile, ref: string) => {
    const format = FORMATS[file.mime];
    if (!format)
      throw new DocumentError('UNKNOWN_ASSET', `${ref}: unsupported image type ${file.mime}`);
    return { data: Buffer.from(file.data), format };
  };
  return {
    layout,
    colors: {
      text: '#1a1a1a',
      primary,
      primaryText: inkOf(primary),
      onPrimary: readableOn(primary),
      accent: layout.theme.accent,
      muted: '#6b7280',
      white: '#ffffff',
      border: '#e5e7eb',
      rowAlt: '#f8f9fb',
    },
    t: (text) => interpolate(text, variables),
    value: (path) =>
      path
        .split('.')
        .reduce<unknown>(
          (node, key) =>
            node && typeof node === 'object' ? (node as Record<string, unknown>)[key] : undefined,
          variables,
        ),
    asset: (ref) => {
      const file = assets.get(assetIdOf(ref));
      if (!file)
        throw new DocumentError('UNKNOWN_ASSET', `${ref} was not provided to the renderer`);
      return image(file, ref);
    },
    schoolLogo: () => {
      const file = assets.get(SCHOOL_LOGO);
      return file ? image(file, SCHOOL_LOGO) : undefined;
    },
    qrDataUrl: input.qrDataUrl,
    draft: input.draft ?? false,
  };
}
