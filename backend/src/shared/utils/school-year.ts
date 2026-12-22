/**
 * The school year a date falls in, as `2025-2026`: a year starts in August, so September 2025 and
 * March 2026 are both in `2025-2026`.
 *
 * It lives here, away from the documents, because the database schema needs it to date an
 * enrollment and the schema must not import a module that imports the schema.
 */
export function schoolYearOf(start: Date): string {
  const year = start.getUTCFullYear();
  const first = start.getUTCMonth() >= 7 ? year : year - 1;
  return `${first}-${first + 1}`;
}
