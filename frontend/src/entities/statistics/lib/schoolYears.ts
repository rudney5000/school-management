/** The school year a date falls in: it starts in August, as on the server (`2026-2027`). */
export function schoolYearOf(date: Date): string {
  const first = date.getUTCMonth() >= 7 ? date.getUTCFullYear() : date.getUTCFullYear() - 1;
  return `${first}-${first + 1}`;
}

/** The current school year and the ones before it, most recent first. */
export function recentSchoolYears(today: Date, count = 5): string[] {
  const first = Number(schoolYearOf(today).slice(0, 4));
  return Array.from({ length: count }, (_, i) => `${first - i}-${first - i + 1}`);
}
