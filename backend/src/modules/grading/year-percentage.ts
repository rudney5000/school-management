import { and, eq, inArray, isNotNull, sum } from 'drizzle-orm';
import { db } from '@/db';
import {
  academicPeriods,
  classCourses,
  enrollments,
  grades,
  isEnrollmentOfYear,
} from '@/db/schema';
import { ClassesService } from '@/modules/classes/classes.service';
import { schoolYearOf } from '@/shared/utils/school-year';
import { classCourseOfGrade, subjectCoefficient } from './class-course-coefficient';
import { percentOf } from './grading';

const classesService = new ClassesService();

/**
 * The percentage of the school year in a class for each of the students, or null for those who are
 * not graded in every course of every period of that year: a partial result must not be printed.
 *
 * It reads the grades of all the students at once, in a fixed number of queries, so that a class
 * of any size costs the same number of round trips.
 */
export async function yearPercentages(
  subSchoolId: string,
  studentIds: string[],
  classId: string,
  schoolYear: string,
  weighted: boolean,
): Promise<Map<string, number | null>> {
  const results = new Map<string, number | null>(studentIds.map((id) => [id, null]));
  if (studentIds.length === 0) return results;

  const periods = (
    await db.select().from(academicPeriods).where(eq(academicPeriods.subSchoolId, subSchoolId))
  ).filter((period) => schoolYearOf(period.startDate) === schoolYear);
  if (periods.length === 0) return results;

  // Without courses in the class there is nothing a student could be complete in.
  const expectedCourseIds = await classesService.getExpectedCourseIds(classId);
  if (expectedCourseIds.length === 0) return results;

  const enrolled = (
    await db
      .select({ studentId: enrollments.studentId })
      .from(enrollments)
      .where(
        and(
          eq(enrollments.classId, classId),
          inArray(enrollments.studentId, studentIds),
          isEnrollmentOfYear(schoolYear),
        ),
      )
  ).map((row) => row.studentId);
  if (enrolled.length === 0) return results;

  const periodIds = periods.map((period) => period.id);
  const inYear = and(
    eq(grades.classId, classId),
    inArray(grades.studentId, enrolled),
    inArray(grades.academicPeriodId, periodIds),
  );

  const graded = await db
    .selectDistinct({
      studentId: grades.studentId,
      courseId: grades.courseId,
      periodId: grades.academicPeriodId,
    })
    .from(grades)
    .where(and(inYear, isNotNull(grades.score)));
  const gradedBy = new Map<string, Set<string>>();
  for (const row of graded) {
    const own = gradedBy.get(row.studentId) ?? new Set<string>();
    own.add(`${row.periodId}:${row.courseId}`);
    gradedBy.set(row.studentId, own);
  }
  const complete = enrolled.filter((studentId) => {
    const own = gradedBy.get(studentId);
    return (
      !!own &&
      periodIds.every((periodId) =>
        expectedCourseIds.every((courseId) => own.has(`${periodId}:${courseId}`)),
      )
    );
  });
  if (complete.length === 0) return results;

  const totals = await db
    .select({
      studentId: grades.studentId,
      score: sum(grades.score),
      max: sum(grades.maxScore),
      coefficient: subjectCoefficient,
    })
    .from(grades)
    .leftJoin(classCourses, classCourseOfGrade)
    .where(
      and(
        eq(grades.classId, classId),
        inArray(grades.studentId, complete),
        inArray(grades.academicPeriodId, periodIds),
      ),
    )
    .groupBy(grades.studentId, grades.courseId);

  const linesBy = new Map<string, { score: number | null; max: number; coefficient: number }[]>();
  for (const row of totals) {
    const lines = linesBy.get(row.studentId) ?? [];
    lines.push({
      score: row.score === null ? null : Number(row.score),
      max: Number(row.max),
      coefficient: Number(row.coefficient ?? 1),
    });
    linesBy.set(row.studentId, lines);
  }
  for (const [studentId, lines] of linesBy) results.set(studentId, percentOf(lines, weighted));
  return results;
}

/** The percentage of the school year of one student; see `yearPercentages`. */
export async function yearPercentage(
  subSchoolId: string,
  studentId: string,
  classId: string,
  schoolYear: string,
  weighted: boolean,
): Promise<number | null> {
  const results = await yearPercentages(subSchoolId, [studentId], classId, schoolYear, weighted);
  return results.get(studentId) ?? null;
}
