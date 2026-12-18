import { and, eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import { enrollments, isActiveEnrollment } from '@/db/schema/enrollments';
import { parentStudents } from '@/db/schema/parents';
import { users } from '@/db/schema/users';
import { courses } from '@/db/schema/courses';
import { classCourses } from '@/db/schema/classes';
import { schedules } from '@/db/schema/schedule';

/**
 * The students whose records this account may read: a student reads their own, a parent
 * their children's, a teacher those of the classes they teach. `null` for the staff, who
 * read by the role they hold, not by who they are.
 */
export async function readableStudentIds(user: {
  id: string;
  role: string;
}): Promise<string[] | null> {
  if (user.role === 'teacher') {
    const scope = await teacherScope(user);
    if (!scope || scope.classIds.length === 0) return [];
    const rows = await db
      .select({ studentId: enrollments.studentId })
      .from(enrollments)
      .where(and(inArray(enrollments.classId, scope.classIds), isActiveEnrollment()));
    return [...new Set(rows.map((r) => r.studentId))];
  }

  if (user.role !== 'student' && user.role !== 'parent') return null;

  const [account] = await db
    .select({ studentId: users.studentId, parentId: users.parentId })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);

  if (user.role === 'student') return account?.studentId ? [account.studentId] : [];

  if (!account?.parentId) return [];
  const links = await db
    .select({ studentId: parentStudents.studentId })
    .from(parentStudents)
    .where(eq(parentStudents.parentId, account.parentId));
  return links.map((l) => l.studentId);
}

/**
 * The classes whose timetable and exams this account may read: the classes its readable
 * students are enrolled in. `null` for the roles that read by what they hold.
 */
export async function readableClassIds(user: {
  id: string;
  role: string;
}): Promise<string[] | null> {
  const studentIds = await readableStudentIds(user);
  if (studentIds === null) return null;
  if (studentIds.length === 0) return [];

  const rows = await db
    .select({ classId: enrollments.classId })
    .from(enrollments)
    .where(and(inArray(enrollments.studentId, studentIds), isActiveEnrollment()));
  return [...new Set(rows.map((r) => r.classId))];
}

/**
 * What a teacher teaches: their courses, and the classes those courses are given to (by the
 * curriculum or by a timetable slot of theirs). `null` for every other role.
 */
export async function teacherScope(user: {
  id: string;
  role: string;
}): Promise<{ courseIds: string[]; classIds: string[] } | null> {
  if (user.role !== 'teacher') return null;

  const [account] = await db
    .select({ teacherId: users.teacherId })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);
  if (!account?.teacherId) return { courseIds: [], classIds: [] };

  const taught = await db
    .select({ id: courses.id })
    .from(courses)
    .where(eq(courses.teacherId, account.teacherId));
  const courseIds = taught.map((c) => c.id);

  const [byCurriculum, bySlot] = await Promise.all([
    courseIds.length === 0
      ? []
      : db
          .select({ classId: classCourses.classId })
          .from(classCourses)
          .where(inArray(classCourses.courseId, courseIds)),
    db
      .select({ classId: schedules.classId })
      .from(schedules)
      .where(eq(schedules.teacherId, account.teacherId)),
  ]);

  return {
    courseIds,
    classIds: [...new Set([...byCurriculum, ...bySlot].map((r) => r.classId))],
  };
}
