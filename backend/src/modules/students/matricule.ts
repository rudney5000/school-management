import { and, eq, isNotNull, like, sql } from 'drizzle-orm';
import type { db } from '@/db';
import { students, subSchools } from '@/db/schema';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** `CODE-2026-0001`: the campus, the year of enrollment, then a number that counts up. */
const WIDTH = 4;

/** The campus code with only what a registration number may hold: letters, digits. */
const prefixOf = (campusCode: string, year: string) =>
  `${campusCode.toUpperCase().replace(/[^A-Z0-9]+/g, '')}-${year}-`;

/**
 * Hands out the next registration numbers of a campus for the year of the enrollment.
 *
 * The numbers are not kept in a counter of their own: the next one is the highest already given
 * with this prefix plus one, so a campus restored from a snapshot, or filled by its school
 * server, needs nothing more. A lock per campus keeps two creations from taking the same one.
 */
export async function nextMatricules(
  tx: Tx,
  subSchoolId: string,
  enrollmentYears: string[],
): Promise<string[]> {
  if (enrollmentYears.length === 0) return [];
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`matricule:${subSchoolId}`}))`);

  const [campus] = await tx
    .select({ code: subSchools.code })
    .from(subSchools)
    .where(eq(subSchools.id, subSchoolId));
  const code = campus?.code ?? 'ECO';

  const counters = new Map<string, number>();
  const result: string[] = [];
  for (const year of enrollmentYears) {
    const prefix = prefixOf(code, year);
    let last = counters.get(prefix);
    if (last === undefined) {
      const [row] = await tx
        .select({
          last: sql<number>`coalesce(max(substring(${students.matricule} from '[0-9]+$')::int), 0)`,
        })
        .from(students)
        .where(
          and(
            eq(students.subSchoolId, subSchoolId),
            isNotNull(students.matricule),
            like(students.matricule, `${prefix}%`),
            sql`${students.matricule} ~ ${`^${prefix}[0-9]+$`}`,
          ),
        );
      last = Number(row?.last ?? 0);
    }
    last += 1;
    counters.set(prefix, last);
    result.push(`${prefix}${String(last).padStart(WIDTH, '0')}`);
  }
  return result;
}

/** The year a `YYYY-MM-DD` date falls in; the matricule counts per enrollment year. */
export const yearOfDate = (date: string): string => date.slice(0, 4);
