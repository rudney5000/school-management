import { and, eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import { classCourses, grades } from '@/db/schema';

/**
 * Joins to a grade the subject of its class, where the coefficient of the subject is set. Used
 * with `subjectCoefficient`, by every query that adds the grades of a subject up into one line.
 */
export const classCourseOfGrade = and(
  eq(classCourses.classId, grades.classId),
  eq(classCourses.courseId, grades.courseId),
);

/**
 * The coefficient of a subject in an average: the one the class gave it, else the highest of the
 * coefficients the grades were entered with (how it was read before a class could set one).
 */
export const subjectCoefficient = sql<
  string | null
>`coalesce(max(${classCourses.coefficient}), max(${grades.coefficient}))`;

/** The coefficient a class gave a subject, or null when it set none. */
export async function coefficientOfClassCourse(
  classId: string,
  courseId: string,
): Promise<number | null> {
  const [row] = await db
    .select({ coefficient: classCourses.coefficient })
    .from(classCourses)
    .where(and(eq(classCourses.classId, classId), eq(classCourses.courseId, courseId)));
  return row?.coefficient == null ? null : Number(row.coefficient);
}
