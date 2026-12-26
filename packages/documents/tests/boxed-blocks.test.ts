import { describe, expect, it } from 'vitest';
import {
  blockAssets,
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
const LOGO = 'asset:bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const base = bulletinOfficielRdc.layout;
const withBlocks = (...blocks: unknown[]): LayoutInput => ({
  ...base,
  blocks: [...(base.blocks as unknown[]), ...blocks] as LayoutInput['blocks'],
});
const images = (pdf: Uint8Array) =>
  (
    Buffer.from(pdf)
      .toString('latin1')
      .match(/\/Subtype \/Image/g) ?? []
  ).length;
const render = (layout: LayoutInput) =>
  renderDocument({ type: bulletin, layout, payload: bulletin.sample, document });

const councilPanels = {
  type: 'panels',
  panels: [
    {
      title: 'DÉCISIONS DU CONSEIL',
      rows: [
        { kind: 'field', label: 'Absences', value: '—' },
        { kind: 'text', text: 'Rang {{rank.position}} / {{rank.of}}', bold: true },
        { kind: 'check', text: 'Tableau d’honneur' },
        { kind: 'pill', text: '{{mention}}' },
      ],
    },
    { title: 'MENTION', width: 2, rows: [{ kind: 'text', text: '{{student.fullName}}' }] },
  ],
};

describe('boxes, boxed titles, table grids and boxed signatures', () => {
  it('accepts every kind of row, and renders boxes side by side', async () => {
    const layout = withBlocks(councilPanels);
    expect(validateLayout(layout, bulletin).ok).toBe(true);
    const pdf = await render(layout);
    expect(Buffer.from(pdf.subarray(0, 5)).toString()).toBe('%PDF-');
  });

  it('reads the variables of every text of a box, with the path of the bad one', () => {
    const result = validateLayout(
      withBlocks({
        type: 'panels',
        panels: [
          {
            title: '{{eleve}}',
            rows: [
              { kind: 'field', label: 'Rang', value: '{{rank.position|nope}}' },
              { kind: 'text', text: '{{student.nom}}' },
            ],
          },
        ],
      }),
      bulletin,
    );
    expect(result.ok).toBe(false);
    // The box comes after the blocks of the starter.
    const at = (base.blocks as unknown[]).length;
    expect(result.issues.map((i) => i.path)).toEqual([
      `blocks.${at}.panels.0.title`,
      `blocks.${at}.panels.0.rows.0.value`,
      `blocks.${at}.panels.0.rows.1.text`,
    ]);
  });

  it('refuses a row that is nothing, more than three boxes, and a width out of range', () => {
    expect(
      validateLayout(
        withBlocks({ type: 'panels', panels: [{ rows: [{ kind: 'dance', text: 'x' }] }] }),
        bulletin,
      ).ok,
    ).toBe(false);
    const four = Array.from({ length: 4 }, () => ({ rows: [] }));
    expect(validateLayout(withBlocks({ type: 'panels', panels: four }), bulletin).ok).toBe(false);
    expect(
      validateLayout(withBlocks({ type: 'panels', panels: [{ width: 40, rows: [] }] }), bulletin)
        .ok,
    ).toBe(false);
  });

  it('lists the logos of the boxes as images of the school', () => {
    const block = {
      type: 'panels' as const,
      gap: 3,
      panels: [
        { logo: LOGO, titleStyle: 'dark' as const, width: 1, rounded: false, rows: [] },
        { titleStyle: 'dark' as const, width: 1, rounded: false, rows: [] },
      ],
    };
    expect(blockAssets(block)).toEqual([{ path: 'panels.0.logo', ref: LOGO }]);
    expect(
      validateLayout(withBlocks({ ...block, panels: [{ logo: LOGO, rows: [] }] }), bulletin, {
        assetIds: new Set(),
      }).ok,
    ).toBe(false);
  });

  it('boxes a title with a text at its right, and rules a grid as a table', () => {
    const layout = withBlocks(
      {
        type: 'title',
        text: 'BULLETIN DE NOTES : {{period.name}}',
        aside: 'Année scolaire : {{period.schoolYear}}',
        box: 'outlined',
      },
      { type: 'title', text: 'BULLETIN', subtitle: '{{period.schoolYear}}', box: 'filled' },
      {
        type: 'infoGrid',
        style: 'table',
        columns: 1,
        items: [{ label: 'Matricule', value: '{{student.matricule}}' }],
      },
    );
    expect(validateLayout(layout, bulletin).ok).toBe(true);
    expect(
      validateLayout(withBlocks({ type: 'title', text: 'x', aside: '{{nope}}' }), bulletin).ok,
    ).toBe(false);
    expect(
      validateLayout(withBlocks({ type: 'title', text: 'x', box: 'round' }), bulletin).ok,
    ).toBe(false);
  });

  it('puts the verification QR code in a box of the signatures', async () => {
    const without = await render(base);
    const boxed = withBlocks({
      type: 'signatures',
      boxed: true,
      height: 30,
      place: 'Fait à {{school.city}}',
      slots: [{ role: 'Vérification', qr: true }, { role: 'Visa du chef' }],
    });
    expect(validateLayout(boxed, bulletin).ok).toBe(true);
    // The starter prints no QR of its own besides the one of its qrVerify block.
    const withoutQr = (layout: LayoutInput): LayoutInput => ({
      ...layout,
      blocks: (layout.blocks as Array<{ type: string }>).filter(
        (block) => block.type !== 'qrVerify',
      ) as LayoutInput['blocks'],
    });
    const plain = await render(withoutQr(base));
    const withQrSlot = await render(withoutQr(boxed));
    expect(images(withQrSlot)).toBeGreaterThan(images(plain));
    expect(images(without)).toBeGreaterThanOrEqual(images(plain));
  });

  it('still prints the signatures as lines when they are not boxed', async () => {
    const layout = withBlocks({
      type: 'signatures',
      slots: [{ role: 'Le Titulaire' }, { role: 'Le Chef' }],
    });
    expect(validateLayout(layout, bulletin).ok).toBe(true);
    expect(
      Buffer.from(await render(layout))
        .subarray(0, 5)
        .toString(),
    ).toBe('%PDF-');
  });
});
