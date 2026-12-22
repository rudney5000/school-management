/** `2026-10` as "octobre 2026", in the language of the screen. */
export function formatMonth(key: string, locale: string): string {
  const [year, month] = key.split('-').map(Number) as [number, number];
  const text = new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, 1)));
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The month of today as `YYYY-MM`, by the clock of the person, not of the server. */
export const currentMonth = (): string => new Date().toLocaleDateString('en-CA').slice(0, 7);
