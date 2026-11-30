import { and, desc, eq } from 'drizzle-orm';
import { academicPeriods, courses, grades, studentAttendances, students } from '@/db/schema';
import type { ChangeSubject } from '@/db/schema';
import type { Tx } from '@/lib/sync/rows';
import { TARGETS, type TargetName } from './change-requests.targets';

/** A record a change may be asked for, with the values that may be changed. */
export type ChangeTarget = {
  rowId: string;
  subject: ChangeSubject;
  values: Record<string, unknown>;
};

/** The most recent ones: enough to find the record to correct. */
const LIMIT = 100;

const pick = (name: TargetName, row: Record<string, unknown>) =>
  Object.fromEntries(Object.keys(TARGETS[name]).map((field) => [field, row[field]]));

const fullName = (s: { firstName: string; lastName: string }) => `${s.firstName} ${s.lastName}`;

/** The campus's records matching one student, or one row, in words. */
export async function findSubjects(
  tx: Tx,
  name: TargetName,
  subSchoolId: string,
  filter: { studentId?: string; rowId?: string },
): Promise<ChangeTarget[]> {
  if (name === 'grades') {
    const rows = await tx
      .select({
        grade: grades,
        student: students,
        courseName: courses.name,
        periodName: academicPeriods.name,
      })
      .from(grades)
      .innerJoin(students, eq(grades.studentId, students.id))
      .innerJoin(courses, eq(grades.courseId, courses.id))
      .innerJoin(academicPeriods, eq(grades.academicPeriodId, academicPeriods.id))
      .where(
        and(
          eq(grades.subSchoolId, subSchoolId),
          filter.studentId ? eq(grades.studentId, filter.studentId) : undefined,
          filter.rowId ? eq(grades.id, filter.rowId) : undefined,
        ),
      )
      .orderBy(desc(academicPeriods.startDate), courses.name, desc(grades.createdAt))
      .limit(LIMIT);

    return rows.map(({ grade, student, courseName, periodName }) => ({
      rowId: grade.id,
      subject: {
        studentName: fullName(student),
        courseName,
        periodName,
        gradeType: grade.gradeType,
      },
      values: pick(name, grade),
    }));
  }

  const rows = await tx
    .select({ attendance: studentAttendances, student: students, courseName: courses.name })
    .from(studentAttendances)
    .innerJoin(students, eq(studentAttendances.studentId, students.id))
    .leftJoin(courses, eq(studentAttendances.courseId, courses.id))
    .where(
      and(
        eq(studentAttendances.subSchoolId, subSchoolId),
        filter.studentId ? eq(studentAttendances.studentId, filter.studentId) : undefined,
        filter.rowId ? eq(studentAttendances.id, filter.rowId) : undefined,
      ),
    )
    .orderBy(desc(studentAttendances.date))
    .limit(LIMIT);

  return rows.map(({ attendance, student, courseName }) => ({
    rowId: attendance.id,
    subject: { studentName: fullName(student), courseName, date: attendance.date },
    values: pick(name, attendance),
  }));
}
