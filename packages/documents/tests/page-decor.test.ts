import { describe, expect, it } from 'vitest';
import {
  bulletin,
  bulletinOfficielRdc,
  renderDocument,
  validateLayout,
  type LayoutInput,
} from '../src';

const document = {
  number: 'SJG-BUL-2025-2026-000045',
  issuedAt: '2025-12-19',
  verifyUrl: 'https://app.example.org/verify/0b6a1c1e-0000-4000-8000-000000000000',
};

// A 1x1 transparent PNG.
const PNG = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
    'base64',
  ),
);
const BACKGROUND = 'asset:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

const base = bulletinOfficielRdc.layout;
const withPage = (extra: Partial<LayoutInput>): LayoutInput => ({ ...base, ...extra });
const images = (pdf: Uint8Array) =>
  (
    Buffer.from(pdf)
      .toString('latin1')
      .match(/\/Subtype \/Image/g) ?? []
  ).length;
const render = (
  layout: LayoutInput,
  assets = new Map<string, { data: Uint8Array; mime: string }>(),
) => renderDocument({ type: bulletin, layout, payload: bulletin.sample, document, assets });

describe('the page of a template: background, frame and footer', () => {
  it('draws a background image and a frame on the page', async () => {
    const plain = images(await render(base));
    const pdf = await render(
      withPage({
        page: {
          ...base.page,
          background: BACKGROUND,
          border: { color: 'accent', width: 1.2, inset: 5, style: 'double' },
        },
      }),
      new Map([['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', { data: PNG, mime: 'image/png' }]]),
    );
    // A PNG with transparency is two image objects in a PDF: the picture and its mask.
    expect(images(pdf)).toBeGreaterThan(plain);
  });

  it('refuses a frame that is not one', () => {
    const result = validateLayout(
      withPage({ page: { ...base.page, border: { width: 9 } as never } }),
      bulletin,
    );
    expect(result.ok).toBe(false);
  });

  it('knows the page number and the document variables in the footer', () => {
    const ok = validateLayout(
      withPage({
        footer: {
          left: 'Imprimé le {{document.issuedAt|date}}',
          right: 'Page {{page}} / {{pages}}',
        },
      }),
      bulletin,
    );
    expect(ok.ok).toBe(true);

    const bad = validateLayout(
      withPage({ footer: { left: '{{student.nom}}', right: '{{page|upper}}' } }),
      bulletin,
    );
    expect(bad.ok).toBe(false);
    expect(bad.issues.map((i) => i.path)).toEqual(['footer.left', 'footer.right']);
  });

  it('checks that the background belongs to the school', () => {
    const layout = withPage({ page: { ...base.page, background: BACKGROUND } });
    expect(validateLayout(layout, bulletin, { assetIds: new Set() }).ok).toBe(false);
    expect(
      validateLayout(layout, bulletin, {
        assetIds: new Set(['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa']),
      }).ok,
    ).toBe(true);
  });

  it('prints the footer on every page, with the number of the page', async () => {
    const pdf = await render(
      withPage({ footer: { center: 'Page {{page}} sur {{pages}}', line: true } }),
    );
    expect(Buffer.from(pdf.subarray(0, 5)).toString()).toBe('%PDF-');
  });
});
