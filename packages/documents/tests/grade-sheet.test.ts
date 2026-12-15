import { describe, expect, it } from 'vitest';
import { renderGradeSheet, type GradeSheetDocumentProps } from '../src';

const sheet: GradeSheetDocumentProps = {
  locale: 'fr',
  schoolName: 'Complexe Scolaire Saint-Joseph',
  className: '6ème A',
  courseName: 'Mathématiques',
  examTitle: 'Interrogation 1',
  examDate: '12 oct. 2025',
  periodName: '1er Trimestre',
  maxScore: '20',
  coefficient: '2',
  teacherName: 'Patrick Lukusa',
  code: 'K7QM-4XPA',
  printedOn: '2025-10-12T08:00:00.000Z',
  students: [
    { number: 1, name: 'Marie Kabila' },
    { number: 2, name: 'Élie Mukendi' },
  ],
};

const pageCount = (pdf: Uint8Array) =>
  (
    Buffer.from(pdf)
      .toString('latin1')
      .match(/\/Type\s*\/Page[^s]/g) ?? []
  ).length;

describe('renderGradeSheet', () => {
  it('prints the class list of an assessment on one page, in every language', async () => {
    for (const locale of ['fr', 'en', 'ru', 'ln'] as const) {
      const pdf = await renderGradeSheet({ ...sheet, locale });
      expect(Buffer.from(pdf.subarray(0, 5)).toString()).toBe('%PDF-');
      expect(pageCount(pdf)).toBe(1);
    }
  });

  it('runs over to a second page for a long class list', async () => {
    const students = Array.from({ length: 80 }, (_, i) => ({
      number: i + 1,
      name: `Élève ${i + 1}`,
    }));
    const pdf = await renderGradeSheet({ ...sheet, students });

    expect(pageCount(pdf)).toBeGreaterThan(1);
  });
});
