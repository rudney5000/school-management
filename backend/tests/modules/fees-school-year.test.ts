import { describe, expect, it } from 'vitest';
import { schoolYearMonths } from '@/modules/fees/school-year';

const period = (start: string, end: string) => ({
  startDate: new Date(`${start}T00:00:00Z`),
  endDate: new Date(`${end}T00:00:00Z`),
});

describe('the months fees are followed over', () => {
  it('runs from the first term to the last of the school year of the day', () => {
    const terms = [
      period('2026-09-07', '2026-12-12'),
      period('2027-01-11', '2027-03-26'),
      period('2027-04-05', '2027-07-10'),
      // The year before: not this one.
      period('2025-09-01', '2025-11-30'),
    ];

    const months = schoolYearMonths(terms, new Date('2026-12-22T00:00:00Z'));

    expect(months[0]).toBe('2026-09');
    expect(months.at(-1)).toBe('2027-07');
    expect(months).toHaveLength(11);
  });

  it('is at least ten months, even when only the first terms are set', () => {
    const months = schoolYearMonths(
      [period('2026-10-05', '2027-01-30')],
      new Date('2026-11-01T00:00:00Z'),
    );

    expect(months[0]).toBe('2026-10');
    expect(months.at(-1)).toBe('2027-07');
    expect(months).toHaveLength(10);
  });

  it('follows September to June when the campus has set no term for this year', () => {
    const months = schoolYearMonths(
      [period('2024-09-02', '2025-06-30')],
      new Date('2026-12-22T00:00:00Z'),
    );

    expect(months[0]).toBe('2026-09');
    expect(months.at(-1)).toBe('2027-06');
  });

  it('starts the new school year in August: the months of the summer belong to the next one', () => {
    expect(schoolYearMonths([], new Date('2026-08-15T00:00:00Z'))[0]).toBe('2026-09');
    expect(schoolYearMonths([], new Date('2026-07-15T00:00:00Z'))[0]).toBe('2025-09');
    expect(schoolYearMonths([], new Date('2026-01-10T00:00:00Z'))[0]).toBe('2025-09');
  });

  it('crosses a year without skipping or repeating a month', () => {
    const months = schoolYearMonths([], new Date('2026-12-22T00:00:00Z'));

    expect(months).toEqual([
      '2026-09',
      '2026-10',
      '2026-11',
      '2026-12',
      '2027-01',
      '2027-02',
      '2027-03',
      '2027-04',
      '2027-05',
      '2027-06',
    ]);
  });
});
