import { schoolYearOf } from '@/modules/documents/collectors/bulletin.collector';

/** The part of a month a fee is followed by: `YYYY-MM`. */
export const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
/** The key of a fee paid once for the whole year, as opposed to a month. */
export const YEAR = 'YEAR';

export const monthKey = (date: Date): string =>
  `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;

const addMonths = (key: string, count: number): string => {
  const [year, month] = key.split('-').map(Number) as [number, number];
  const index = year * 12 + (month - 1) + count;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
};

const range = (first: string, last: string): string[] => {
  const months: string[] = [];
  for (let key = first; key <= last; key = addMonths(key, 1)) months.push(key);
  return months;
};

/**
 * The months fees are followed over: those of the school year of `today`, from its first term to
 * its last, and at least ten. A campus that has not set its terms yet follows September to June.
 */
export function schoolYearMonths(
  periods: ReadonlyArray<{ startDate: Date; endDate: Date }>,
  today: Date,
): string[] {
  const year = schoolYearOf(today);
  const own = periods.filter((period) => schoolYearOf(period.startDate) === year);

  if (own.length === 0) {
    // Like everywhere else, a school year starts in August.
    const first = today.getUTCMonth() >= 7 ? today.getUTCFullYear() : today.getUTCFullYear() - 1;
    return range(`${first}-09`, `${first + 1}-06`);
  }

  const start = own.map((period) => monthKey(period.startDate)).sort()[0]!;
  const end = own
    .map((period) => monthKey(period.endDate))
    .sort()
    .at(-1)!;
  const last = end > addMonths(start, 9) ? end : addMonths(start, 9);
  return range(start, last);
}
