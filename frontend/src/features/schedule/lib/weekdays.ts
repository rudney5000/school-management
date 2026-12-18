import type { Schedule } from '@entities/schedule';

export type DayOfWeek = Schedule['dayOfWeek'];

/** In the order of `Date#getDay`: Sunday first. */
export const DAY_ORDER: readonly DayOfWeek[] = [
  'SUNDAY',
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
];

/** Position of a date in a week that starts on Monday: 0 for Monday, 6 for Sunday. */
export const mondayFirstIndex = (date: Date): number => (date.getDay() + 6) % 7;

/** Short weekday name in the language of the interface, Monday first. */
export const weekdayLabels = (locale: string): string[] => {
  const format = new Intl.DateTimeFormat(locale, { weekday: 'short' });
  // 1 January 2024 was a Monday.
  return Array.from({ length: 7 }, (_, i) => format.format(new Date(2024, 0, 1 + i)));
};

export const weekdayLabel = (day: DayOfWeek, locale: string): string =>
  weekdayLabels(locale)[(DAY_ORDER.indexOf(day) + 6) % 7];
