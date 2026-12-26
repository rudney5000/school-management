import { describe, expect, it } from 'vitest';
import {
  DOCUMENT_TYPES,
  STARTERS,
  getDocumentType,
  interpolate,
  renderDocument,
  resultsSummary,
  resultsSummaryPayload,
  resultsSummaryStarter,
  validateLayout,
} from '../src';

const document = {
  number: 'SJG-RES-2026-2027-000001',
  issuedAt: '2026-10-13',
  verifyUrl: 'https://app.example.org/verify/0b6a1c1e-0000-4000-8000-000000000000',
  signerName: 'Jean Muamba',
  signerTitle: 'Le Directeur',
};

describe('the results summary of a term', () => {
  it('is a document type the engine knows, apart from any student', () => {
    expect(DOCUMENT_TYPES.results_summary).toBe(resultsSummary);
    expect(getDocumentType('results_summary').subject).toBeNull();
    expect(resultsSummary.numbering).toEqual({ prefix: 'RES', period: 'schoolYear' });
  });

  it('has a sample that its own payload accepts, with consistent totals', () => {
    const sample = resultsSummaryPayload.parse(resultsSummary.sample);
    const sum = (pick: (row: (typeof sample.rows)[number]) => number) =>
      sample.rows.reduce((total, row) => total + pick(row), 0);
    expect(sample.totals.enrolled.total).toBe(sum((r) => r.enrolled.total));
    expect(sample.totals.admitted.total).toBe(sum((r) => r.admitted.total));
    for (const row of sample.rows) {
      expect(row.enrolled.total).toBe(row.present.total + row.absent.total);
    }
  });

  it('refuses a count that is negative or a band that does not exist', () => {
    const bad = structuredClone(resultsSummary.sample) as typeof resultsSummary.sample;
    bad.rows[0]!.admitted.b18 = -1;
    expect(resultsSummaryPayload.safeParse(bad).success).toBe(false);
    const extra = structuredClone(resultsSummary.sample) as Record<string, unknown>;
    (extra.rows as Array<Record<string, unknown>>)[0]!.admitted = {
      ...(extra.rows as Array<{ admitted: object }>)[0]!.admitted,
      b19: 1,
    };
    expect(resultsSummaryPayload.safeParse(extra).success).toBe(false);
  });

  it('comes with a starter every school receives, which is valid and prints on one landscape page', async () => {
    expect(STARTERS).toContain(resultsSummaryStarter);
    expect(resultsSummaryStarter.documentType).toBe('results_summary');
    expect(validateLayout(resultsSummaryStarter.layout, resultsSummary).ok).toBe(true);
    const pdf = await renderDocument({
      type: resultsSummary,
      layout: resultsSummaryStarter.layout,
      payload: resultsSummary.sample,
      document,
    });
    const text = Buffer.from(pdf).toString('latin1');
    expect(text.slice(0, 5)).toBe('%PDF-');
    expect((text.match(/\/Type \/Page\b/g) ?? []).length).toBe(1);
  });

  it('can be built on the two lists of the statement, and nothing else', () => {
    const at = (resultsSummaryStarter.layout.blocks as unknown[]).length;
    const table = (source: string, path: string) => ({
      type: 'table',
      source,
      columns: [{ header: 'X', path }],
    });
    const check = (block: unknown) =>
      validateLayout(
        {
          ...resultsSummaryStarter.layout,
          blocks: [...(resultsSummaryStarter.layout.blocks as unknown[]), block],
        },
        resultsSummary,
      );
    expect(check(table('retake.rows', 'b980')).ok).toBe(true);
    expect(check(table('rows', 'admitted.b18')).ok).toBe(true);
    const wrong = check(table('rows', 'admitted'));
    expect(wrong.ok).toBe(false);
    expect(wrong.issues[0]?.path).toBe(`blocks.${at}.columns.0.path`);
  });

  it('leaves a zero out of a table of counts with the nozero formatter', () => {
    expect(interpolate('{{n|nozero}}', { n: 0 })).toBe('');
    expect(interpolate('{{n|nozero}}', { n: 4 })).toBe('4');
  });
});
