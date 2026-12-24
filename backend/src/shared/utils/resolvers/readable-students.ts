import { and, eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import { enrollments, isCurrentEnrollment } from '@/db/schema/enrollments';
import { parentStudents } from '@/db/schema/parents';
import { users } from '@/db/schema/users';
import { courses } from '@/db/schema/courses';
import { classCourses } from '@/db/schema/classes';
import { schedules } from '@/db/schema/schedule';
import { currentClassIdsOf } from '@/modules/classes/class-links';
import { effectiveTeacherId } from '@/modules/classes/class-course-teacher';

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
      .where(and(inArray(enrollments.classId, scope.classIds), isCurrentEnrollment()));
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

  return currentClassIdsOf(studentIds);
}

/**
 * What a teacher teaches: the classes where they teach a subject (named for it by the class, or
 * teacher of the subject where the class names none) or have a timetable slot. `teacherId` is
 * `null` for a teacher account with no profile; the whole result is `null` for every other role.
 */
export async function teacherScope(user: {
  id: string;
  role: string;
}): Promise<{ teacherId: string | null; classIds: string[] } | null> {
  if (user.role !== 'teacher') return null;

  const [account] = await db
    .select({ teacherId: users.teacherId })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);
  if (!account?.teacherId) return { teacherId: null, classIds: [] };

  const [byCurriculum, bySlot] = await Promise.all([
    db
      .select({ classId: classCourses.classId })
      .from(classCourses)
      .innerJoin(courses, eq(courses.id, classCourses.courseId))
      .where(eq(effectiveTeacherId, account.teacherId)),
    db
      .select({ classId: schedules.classId })
      .from(schedules)
      .where(eq(schedules.teacherId, account.teacherId)),
  ]);

  return {
    teacherId: account.teacherId,
    classIds: [...new Set([...byCurriculum, ...bySlot].map((r) => r.classId))],
  };
}
