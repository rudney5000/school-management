import { useContext } from 'react';
import { useDocumentAssetUrl } from '@entities/issued-document';
import { interpolate } from '../model/variables';
import type { PageDecor } from '../model/layout';
import { PreviewContext } from './BlockPreview';

/** The image behind the first page and the frame around it, as the PDF will print them. */
export function PageBackdropPreview({
  decor,
  height,
}: {
  decor: PageDecor;
  /** Height of one page, in millimetres. */
  height: number;
}) {
  const p = useContext(PreviewContext);
  const url = useDocumentAssetUrl(decor.background);
  const border = decor.border;
  const stroke = border
    ? { primary: p.primary, accent: p.accent, text: '#1a1a1a', muted: '#6b7280' }[border.color]
    : '';
  const frame = (inset: number, width: number) => (
    <div
      aria-hidden
      style={{
        position: 'absolute',
        top: `${inset}mm`,
        left: `${inset}mm`,
        right: `${inset}mm`,
        height: `${height - 2 * inset}mm`,
        border: `${width}mm solid ${stroke}`,
        pointerEvents: 'none',
      }}
    />
  );
  return (
    <>
      {url && (
        <img
          src={url}
          alt=""
          aria-hidden
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: `${height}mm`,
            objectFit: 'fill',
            pointerEvents: 'none',
          }}
        />
      )}
      {border && frame(border.inset, border.width)}
      {border?.style === 'double' && frame(border.inset + border.width * 3, border.width / 2)}
    </>
  );
}

/** The line at the foot of the first page: its texts with the sample data and page 1 of 1. */
export function PageFooterPreview({
  decor,
  height,
  margins,
}: {
  decor: PageDecor;
  height: number;
  margins: { left: number; right: number; bottom: number };
}) {
  const p = useContext(PreviewContext);
  const footer = decor.footer;
  if (!footer || !(footer.left || footer.center || footer.right)) return null;
  const text = (value?: string) => {
    if (!value) return '';
    try {
      return interpolate(value.replace(/\{\{\s*pages?\s*\}\}/g, '1'), p.sample);
    } catch {
      return value;
    }
  };
  const bottom = Math.max(3, margins.bottom / 2 - 2);
  return (
    <div
      aria-hidden
      style={{
        position: 'absolute',
        left: `${margins.left}mm`,
        right: `${margins.right}mm`,
        top: `${height - bottom}mm`,
        transform: 'translateY(-100%)',
        fontSize: `${footer.size}pt`,
        color: '#6b7280',
        lineHeight: 1.3,
        pointerEvents: 'none',
      }}
    >
      {footer.line && <div style={{ borderTop: '0.5pt solid #e5e7eb', marginBottom: 2 }} />}
      <div style={{ display: 'flex' }}>
        <span style={{ flex: 1, textAlign: 'left' }}>{text(footer.left)}</span>
        <span style={{ flex: 1, textAlign: 'center' }}>{text(footer.center)}</span>
        <span style={{ flex: 1, textAlign: 'right' }}>{text(footer.right)}</span>
      </div>
    </div>
  );
}
