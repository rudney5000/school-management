import { and, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { effectiveTeacherId } from './class-course-teacher';
import { db } from '@/db';
import {
  classCourses,
  classes,
  courses,
  enrollments,
  isCurrentEnrollment,
  schedules,
  students,
  teachers,
} from '@/db/schema';

export type ClassRef = { id: string; name: string };
export type TeacherRef = { id: string; name: string };

type ClassTeacherLink = { classId: string; teacherId: string };

/**
 * Which teacher is attached to which class of a sub-school. A teacher belongs
 * to a class when they are in its timetable, or when they teach one of the
 * courses assigned to it: neither is stored on the teacher, so it is derived.
 */
const classTeacherLinks = async (subSchoolId: string): Promise<ClassTeacherLink[]> => {
  const [fromSchedules, fromCourses] = await Promise.all([
    db
      .select({ classId: schedules.classId, teacherId: schedules.teacherId })
      .from(schedules)
      .where(eq(schedules.subSchoolId, subSchoolId)),
    db
      .select({ classId: classCourses.classId, teacherId: effectiveTeacherId })
      .from(classCourses)
      .innerJoin(classes, eq(classCourses.classId, classes.id))
      .innerJoin(courses, eq(classCourses.courseId, courses.id))
      .where(and(eq(classes.subSchoolId, subSchoolId), isNotNull(effectiveTeacherId))),
  ]);

  const seen = new Set<string>();
  const links: ClassTeacherLink[] = [];
  for (const row of [...fromSchedules, ...fromCourses]) {
    if (!row.teacherId) continue;
    const key = `${row.classId}:${row.teacherId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    links.push({ classId: row.classId, teacherId: row.teacherId });
  }
  return links;
};

/** Teachers of each class, keyed by class id. */
export const teachersByClass = async (subSchoolId: string): Promise<Map<string, TeacherRef[]>> => {
  const links = await classTeacherLinks(subSchoolId);
  const result = new Map<string, TeacherRef[]>();
  if (links.length === 0) return result;

  const rows = await db
    .select({ id: teachers.id, firstName: teachers.firstName, lastName: teachers.lastName })
    .from(teachers)
    .where(
      inArray(
        teachers.id,
        links.map((l) => l.teacherId),
      ),
    );
  const nameOf = new Map(rows.map((t) => [t.id, `${t.firstName} ${t.lastName}`]));

  for (const { classId, teacherId } of links) {
    const name = nameOf.get(teacherId);
    if (!name) continue;
    result.set(classId, [...(result.get(classId) ?? []), { id: teacherId, name }]);
  }
  return result;
};

/** Classes of each teacher, keyed by teacher id. */
export const classesByTeacher = async (subSchoolId: string): Promise<Map<string, ClassRef[]>> => {
  const links = await classTeacherLinks(subSchoolId);
  const result = new Map<string, ClassRef[]>();
  if (links.length === 0) return result;

  const rows = await db
    .select({ id: classes.id, name: classes.name })
    .from(classes)
    .where(eq(classes.subSchoolId, subSchoolId));
  const nameOf = new Map(rows.map((c) => [c.id, c.name]));

  for (const { classId, teacherId } of links) {
    const name = nameOf.get(classId);
    if (!name) continue;
    result.set(teacherId, [...(result.get(teacherId) ?? []), { id: classId, name }]);
  }
  return result;
};

/**
 * Number of enrolled students per class, for this year (archived enrollments, those of other
 * years and deleted students excluded).
 */
export const studentCountByClass = async (subSchoolId: string): Promise<Map<string, number>> => {
  const rows = await db
    .select({ classId: enrollments.classId, count: sql<number>`count(*)::int` })
    .from(enrollments)
    .innerJoin(students, eq(enrollments.studentId, students.id))
    .where(
      and(isCurrentEnrollment(), eq(students.subSchoolId, subSchoolId), isNull(students.deletedAt)),
    )
    .groupBy(enrollments.classId);
  return new Map(rows.map((r) => [r.classId, r.count]));
};

/**
 * Current class of each student: the one of this year, or the last one until they are enrolled
 * again.
 * Only the given students are looked up.
 */
export const currentClassByStudent = async (
  studentIds: string[],
): Promise<Map<string, ClassRef>> => {
  const result = new Map<string, ClassRef>();
  if (studentIds.length === 0) return result;

  const rows = await db
    .select({ studentId: enrollments.studentId, id: classes.id, name: classes.name })
    .from(enrollments)
    .innerJoin(classes, eq(enrollments.classId, classes.id))
    .where(and(isCurrentEnrollment(), inArray(enrollments.studentId, studentIds)))
    .orderBy(enrollments.enrollmentDate);

  // Ordered oldest to newest: the last row wins.
  for (const row of rows) result.set(row.studentId, { id: row.id, name: row.name });
  return result;
};

/** The classes these students are in now (see `isCurrentEnrollment`), each class once. */
export const currentClassIdsOf = async (studentIds: string[]): Promise<string[]> => {
  if (studentIds.length === 0) return [];
  const rows = await db
    .select({ classId: enrollments.classId })
    .from(enrollments)
    .where(and(inArray(enrollments.studentId, studentIds), isCurrentEnrollment()));
  return [...new Set(rows.map((row) => row.classId))];
};
