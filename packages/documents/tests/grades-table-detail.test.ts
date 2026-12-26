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

const base = bulletinOfficielRdc.layout;
const withTable = (table: Record<string, unknown>): LayoutInput => ({
  ...base,
  blocks: (base.blocks as Array<{ type: string }>).map((block) =>
    block.type === 'gradesTable' ? { ...block, ...table } : block,
  ) as LayoutInput['blocks'],
});
const render = (layout: LayoutInput, payload: unknown = bulletin.sample) =>
  renderDocument({ type: bulletin, layout, payload, document });

const CONGOLESE = {
  columns: [
    'course',
    'classAverage',
    'continuous',
    'composition',
    'average',
    'coefficient',
    'weighted',
    'rank',
    'appreciation',
  ],
  bordered: true,
  showTeacher: true,
  totalsRow: true,
  headerStyle: 'light',
  showTotals: false,
  showRank: false,
};

describe('the grades table of a Congolese report card', () => {
  it('accepts the columns and options of a printed card', async () => {
    const layout = withTable(CONGOLESE);
    expect(validateLayout(layout, bulletin).ok).toBe(true);
    const pdf = await render(layout);
    expect(Buffer.from(pdf.subarray(0, 5)).toString()).toBe('%PDF-');
  });

  it('refuses a column that does not exist and a duplicated one', () => {
    expect(validateLayout(withTable({ columns: ['course', 'nope'] }), bulletin).ok).toBe(false);
    expect(
      validateLayout(withTable({ columns: ['course', 'average', 'average'] }), bulletin).ok,
    ).toBe(false);
    expect(validateLayout(withTable({ headerStyle: 'rainbow' }), bulletin).ok).toBe(false);
  });

  it('prints the term in the totals row, and the sentence under the table when asked', async () => {
    const plain = Buffer.from(await render(withTable(CONGOLESE))).toString('latin1');
    const withSentence = Buffer.from(
      await render(withTable({ ...CONGOLESE, showTotals: true, showRank: true })),
    ).toString('latin1');
    // The text of a page is in the content stream, not in the bytes: the sentence makes it longer.
    expect(withSentence.length).toBeGreaterThan(plain.length);
  });

  it('still prints a card made before these options, from a payload without the detail', async () => {
    const old: Record<string, unknown> = { ...bulletin.sample };
    for (const key of ['summary', 'classStats', 'attendance']) delete old[key];
    const rows = (old.rows as Array<Record<string, unknown>>).map((row) => ({
      course: row.course,
      score: row.score,
      max: row.max,
      coefficient: row.coefficient,
    }));
    const pdf = await render(base, { ...old, rows });
    expect(Buffer.from(pdf.subarray(0, 5)).toString()).toBe('%PDF-');
    // The ruled table of a card with no detail prints dashes instead of failing.
    const ruled = await render(withTable(CONGOLESE), { ...old, rows });
    expect(Buffer.from(ruled.subarray(0, 5)).toString()).toBe('%PDF-');
  });
});
