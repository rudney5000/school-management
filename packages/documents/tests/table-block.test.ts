import { describe, expect, it } from 'vitest';
import {
  blockTexts,
  bulletin,
  bulletinOfficielRdc,
  listsOf,
  renderDocument,
  validateLayout,
  type LayoutInput,
} from '../src';
import { layoutSchema } from '../src/engine/layout';

const document = {
  number: 'SJG-BUL-2025-2026-000045',
  issuedAt: '2025-12-19',
  verifyUrl: 'https://app.example.org/verify/0b6a1c1e-0000-4000-8000-000000000000',
};

const base = bulletinOfficielRdc.layout;
const table = (extra: Record<string, unknown> = {}) => ({
  type: 'table',
  source: 'rows',
  columns: [
    { header: 'Cours', path: 'course', width: 3 },
    { header: 'Note', path: 'score', format: 'number|default:—', align: 'right' },
    { header: 'Coef.', path: 'coefficient', align: 'center' },
  ],
  ...extra,
});
const withBlocks = (...blocks: unknown[]): LayoutInput => ({
  ...base,
  blocks: [...(base.blocks as unknown[]), ...blocks] as LayoutInput['blocks'],
});
const render = (layout: LayoutInput, payload: unknown = bulletin.sample) =>
  renderDocument({ type: bulletin, layout, payload, document });
const issuesOf = (layout: LayoutInput) => {
  const result = validateLayout(layout, bulletin);
  return result.ok ? [] : result.issues.map((i) => `${i.path} ${i.message}`);
};

describe('the free table block', () => {
  it('reads its rows from a list of the document and prints them', async () => {
    const layout = withBlocks(table({ groups: [{ label: 'Cours', span: 1 }] }));
    expect(validateLayout(layout, bulletin).ok).toBe(true);
    const pdf = await render(layout);
    expect(Buffer.from(pdf.subarray(0, 5)).toString()).toBe('%PDF-');
  });

  it('knows the lists of a type of document and the values of their rows', () => {
    const lists = listsOf(bulletin);
    expect(lists.map((l) => l.path)).toContain('rows');
    const rows = lists.find((l) => l.path === 'rows')!;
    expect(rows.fields.map((f) => f.path)).toEqual(
      expect.arrayContaining(['course', 'score', 'rank.position', 'average']),
    );
    // A list of plain values or an object is not offered as a source.
    expect(lists.map((l) => l.path)).not.toContain('school');
  });

  it('says what is wrong with the source and the columns, each with its path', () => {
    const at = (base.blocks as unknown[]).length;
    expect(issuesOf(withBlocks(table({ source: 'school' })))).toEqual([
      `blocks.${at}.source school is not a list of the document`,
    ]);
    expect(issuesOf(withBlocks(table({ source: 'nope' })))[0]).toContain(`blocks.${at}.source`);
    expect(
      issuesOf(
        withBlocks(
          table({
            columns: [
              { header: 'A', path: 'course' },
              { header: 'B', path: 'nothing' },
              { header: 'C', path: 'rank' },
              { header: 'D', path: 'score', format: 'upper|pct' },
            ],
          }),
        ),
      ),
    ).toEqual([
      `blocks.${at}.columns.1.path no field rows.nothing`,
      `blocks.${at}.columns.2.path rows.rank is not a single value`,
      `blocks.${at}.columns.3.format unknown formatter |pct`,
    ]);
  });

  it('refuses groups that cover more columns than there are, and a total that is not a row', () => {
    const at = (base.blocks as unknown[]).length;
    expect(
      issuesOf(
        withBlocks(
          table({
            groups: [
              { label: 'A', span: 2 },
              { label: 'B', span: 2 },
            ],
          }),
        ),
      ),
    ).toEqual([`blocks.${at}.groups The groups cover more columns than the table has`]);
    expect(issuesOf(withBlocks(table({ total: 'school' }))).join(' ')).toContain(
      `blocks.${at}.total`,
    );
    expect(issuesOf(withBlocks(table({ total: 'totals' }))).join(' ')).toContain('no field');
  });

  it('checks the variables of the headings like any other text', () => {
    const at = (base.blocks as unknown[]).length;
    const layout = withBlocks(
      table({
        columns: [{ header: '{{student.nom}}', path: 'course' }],
        groups: [{ label: '{{nope}}', span: 1 }],
      }),
    );
    expect(issuesOf(layout)).toEqual([
      `blocks.${at}.columns.0.header {{student.nom}}: no field student.nom`,
      `blocks.${at}.groups.0.label {{nope}}: no field nope`,
    ]);
    const parsed = layoutSchema.parse(layout);
    expect(blockTexts(parsed.blocks.at(-1)!).map((t) => t.path)).toEqual([
      'columns.0.header',
      'groups.0.label',
    ]);
  });

  it('prints an empty cell for a row that lacks a value instead of losing the page', async () => {
    const payload = {
      ...bulletin.sample,
      rows: [{ course: 'Latin', score: null, max: 20, coefficient: 1 }],
    };
    const pdf = await render(withBlocks(table({ emptyText: 'Rien' })), payload);
    expect(Buffer.from(pdf.subarray(0, 5)).toString()).toBe('%PDF-');
  });

  it('is refused by a type that does not list it', () => {
    expect(layoutSchema.safeParse(withBlocks(table())).success).toBe(true);
    const result = validateLayout(
      { ...base, blocks: [...(base.blocks as unknown[]), table()] },
      // The fiche d'inscription has no list of rows and does not allow the block.
      { ...bulletin, blocks: bulletin.blocks.filter((b) => b !== 'table') },
    );
    expect(result.ok).toBe(false);
  });
});
