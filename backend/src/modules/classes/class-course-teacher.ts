import { and, eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import { classCourses, courses } from '@/db/schema';

/**
 * Who teaches a subject in a class: the teacher the class named for it, else the teacher of the
 * subject itself. Used as `coalesce(class_courses.teacher_id, courses.teacher_id)` over a query
 * that joins both tables, so a subject keeps its teacher in every class that names none.
 */
export const effectiveTeacherId = sql<
  string | null
>`coalesce(${classCourses.teacherId}, ${courses.teacherId})`;

/** The teacher of a subject in a class, or `null` when nobody is named for it. */
export async function teacherOfClassCourse(
  classId: string,
  courseId: string,
): Promise<string | null> {
  const [row] = await db
    .select({ teacherId: effectiveTeacherId })
    .from(courses)
    .leftJoin(
      classCourses,
      and(eq(classCourses.courseId, courses.id), eq(classCourses.classId, classId)),
    )
    .where(eq(courses.id, courseId));
  return row?.teacherId ?? null;
}
