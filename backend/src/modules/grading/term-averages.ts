import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { classCourses, grades } from '@/db/schema';
import { classCourseOfGrade, subjectCoefficient } from './class-course-coefficient';
import { classResults, termResult, type StudentGrade } from './report-card-stats';

/**
 * The average out of 20 of every student the class graded in a term: the mean of each course (class
 * work and exam), weighed by the coefficient of the course in the class. A student with no mark has
 * no entry; one whose marks are all empty has null.
 */
export async function termAveragesOfClass(
  classId: string,
  periodId: string,
): Promise<Map<string, number | null>> {
  const results = await courseResultsOfClass(classId, periodId);

  // What each course weighs in this class: the coefficient the class gave it, else the grades'.
  const coefficientRows = await db
    .select({ courseId: grades.courseId, coefficient: subjectCoefficient })
    .from(grades)
    .leftJoin(classCourses, classCourseOfGrade)
    .where(and(eq(grades.classId, classId), eq(grades.academicPeriodId, periodId)))
    .groupBy(grades.courseId);
  const coefficients = new Map(
    coefficientRows.map((row) => [row.courseId, Number(row.coefficient ?? 1)] as const),
  );

  return new Map(
    [...results].map(([studentId, perCourse]) => [
      studentId,
      termResult(
        [...perCourse].map(([courseId, result]) => ({
          average: result.average,
          coefficient: coefficients.get(courseId) ?? 1,
        })),
      ).average,
    ]),
  );
}

/**
 * The average out of 20 of every student the class graded in one course of a term (class work and
 * exam together). A student with no mark in the course has no entry.
 */
export async function courseAveragesOfClass(
  classId: string,
  periodId: string,
  courseId: string,
): Promise<Map<string, number | null>> {
  const results = await courseResultsOfClass(classId, periodId);
  return new Map(
    [...results].flatMap(([studentId, perCourse]) => {
      const result = perCourse.get(courseId);
      return result ? [[studentId, result.average] as const] : [];
    }),
  );
}

/** The result of every course for every student of the class that has a grade in the term. */
async function courseResultsOfClass(classId: string, periodId: string) {
  const rows = await db
    .select({
      studentId: grades.studentId,
      courseId: grades.courseId,
      gradeType: grades.gradeType,
      score: grades.score,
      max: grades.maxScore,
      weight: grades.coefficient,
    })
    .from(grades)
    .where(and(eq(grades.classId, classId), eq(grades.academicPeriodId, periodId)));
  return classResults(
    rows.map(
      (row): StudentGrade => ({
        ...row,
        score: row.score === null ? null : Number(row.score),
        max: Number(row.max),
        weight: Number(row.weight),
      }),
    ),
  );
}
