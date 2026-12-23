import { and, eq, inArray, max, sum } from 'drizzle-orm';
import { db } from '@/db';
import { academicPeriods, grades } from '@/db/schema';
import { GradesService } from '@/modules/grades/grades.service';
import { AppError } from '@/shared/errors/app-error';
import { schoolYearOf } from '@/shared/utils/school-year';
import { percentOf } from './grading';

const gradesService = new GradesService();

/**
 * The percentage of the school year in a class, or null unless every course is
 * graded in every period of that year: a partial result must not be printed.
 */
export async function yearPercentage(
  subSchoolId: string,
  studentId: string,
  classId: string,
  schoolYear: string,
  weighted: boolean,
): Promise<number | null> {
  const periods = (
    await db.select().from(academicPeriods).where(eq(academicPeriods.subSchoolId, subSchoolId))
  ).filter((period) => schoolYearOf(period.startDate) === schoolYear);
  if (periods.length === 0) return null;

  for (const period of periods) {
    try {
      await gradesService.ensureBulletinCanBeSigned(studentId, classId, period.id);
    } catch (error) {
      if (error instanceof AppError) return null;
      throw error;
    }
  }

  const rows = await db
    .select({
      score: sum(grades.score),
      max: sum(grades.maxScore),
      coefficient: max(grades.coefficient),
    })
    .from(grades)
    .where(
      and(
        eq(grades.studentId, studentId),
        eq(grades.classId, classId),
        inArray(
          grades.academicPeriodId,
          periods.map((period) => period.id),
        ),
      ),
    )
    .groupBy(grades.courseId);
  if (rows.length === 0) return null;
  return percentOf(
    rows.map((row) => ({
      score: row.score === null ? null : Number(row.score),
      max: Number(row.max),
      coefficient: Number(row.coefficient ?? 1),
    })),
    weighted,
  );
}
