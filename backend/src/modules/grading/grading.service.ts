import { and, desc, eq, isNull, or } from 'drizzle-orm';
import { db } from '@/db';
import { gradingScales, subSchools } from '@/db/schema';
import { accountsOf } from '@/modules/documents/document-accounts';
import { AppError } from '@/shared/errors/app-error';
import { DEFAULT_SCALE, scaleSchema, type GradingScale } from './grading';

export type GradingScope = 'group' | 'sub_school';

const HISTORY_SIZE = 10;

/** Every change touching a sub-school: its own and its group's, newest first. */
async function changesFor(subSchoolId: string) {
  const [subSchool] = await db
    .select({ schoolId: subSchools.schoolId })
    .from(subSchools)
    .where(eq(subSchools.id, subSchoolId));
  if (!subSchool) throw new AppError('NOT_FOUND', 'Sous-école introuvable', 404);

  const rows = await db
    .select()
    .from(gradingScales)
    .where(
      and(
        eq(gradingScales.schoolId, subSchool.schoolId),
        or(isNull(gradingScales.subSchoolId), eq(gradingScales.subSchoolId, subSchoolId)),
      ),
    )
    .orderBy(desc(gradingScales.createdAt));

  return { schoolId: subSchool.schoolId, rows };
}

/** The scale in force: the sub-school's own, else its group's, else the default. */
function resolve(rows: (typeof gradingScales.$inferSelect)[]) {
  const latest = (own: boolean) => {
    const settings = rows.find((row) => (row.subSchoolId !== null) === own)?.settings;
    return settings ? scaleSchema.parse(settings) : null;
  };
  const subSchool = latest(true);
  const group = latest(false);
  const source: GradingScope | 'default' = subSchool ? 'sub_school' : group ? 'group' : 'default';

  return { source, effective: subSchool ?? group ?? DEFAULT_SCALE, subSchool, group };
}

export async function gradingScaleOf(subSchoolId: string): Promise<GradingScale> {
  return resolve((await changesFor(subSchoolId)).rows).effective;
}

/** The scale a school or its group chose; null while it keeps the default. */
export async function chosenScaleOf(subSchoolId: string): Promise<GradingScale | null> {
  const { source, effective } = resolve((await changesFor(subSchoolId)).rows);
  return source === 'default' ? null : effective;
}

export class GradingService {
  async overview(subSchoolId: string) {
    const { rows } = await changesFor(subSchoolId);
    const recent = rows.slice(0, HISTORY_SIZE);
    const accounts = await accountsOf([...new Set(recent.map((row) => row.createdBy))]);

    return {
      ...resolve(rows),
      history: recent.map((row) => ({
        createdAt: row.createdAt,
        scope: row.subSchoolId === null ? ('group' as const) : ('sub_school' as const),
        by: accounts.get(row.createdBy)?.name ?? null,
        reset: row.settings === null,
      })),
    };
  }

  async save(
    subSchoolId: string,
    userId: string,
    scope: GradingScope,
    settings: GradingScale | null,
  ): Promise<void> {
    const { schoolId } = await changesFor(subSchoolId);
    await db.insert(gradingScales).values({
      schoolId,
      subSchoolId: scope === 'group' ? null : subSchoolId,
      settings,
      createdBy: userId,
    });
  }
}
