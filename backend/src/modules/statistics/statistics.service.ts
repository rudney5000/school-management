import { and, asc, between, eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import {
  classes,
  enrollments,
  isActiveEnrollment,
  studentAttendances,
  students,
} from '@/db/schema';
import { schoolYearOf } from '@/shared/utils/school-year';

export type GenderCount = { male: number; female: number; total: number };

export type ClassEnrollment = GenderCount & { classId: string; name: string };
export type LevelEnrollment = GenderCount & { gradeLevel: string | null; classes: number };

export type EnrollmentStatistics = {
  schoolYear: string;
  totals: GenderCount;
  byLevel: LevelEnrollment[];
  byClass: ClassEnrollment[];
};

const empty = (): GenderCount => ({ male: 0, female: 0, total: 0 });

const add = (into: GenderCount, from: GenderCount): void => {
  into.male += from.male;
  into.female += from.female;
  into.total += from.total;
};

export type AttendanceCounts = {
  present: number;
  absent: number;
  late: number;
  excused: number;
  /** Every record of attendance: present, absent, late and excused. */
  total: number;
  /** (present + late) / total, in percent with one decimal; null when nothing was recorded. */
  presenceRate: number | null;
};

export type ClassAttendance = AttendanceCounts & {
  classId: string;
  name: string;
  gradeLevel: string | null;
};
export type MonthAttendance = AttendanceCounts & { month: string };

export type AttendanceStatistics = {
  schoolYear: string;
  /** The days the year is read over: 1 August to 31 July. */
  from: string;
  to: string;
  totals: AttendanceCounts;
  byClass: ClassAttendance[];
  byMonth: MonthAttendance[];
};

const noCounts = (): AttendanceCounts => ({
  present: 0,
  absent: 0,
  late: 0,
  excused: 0,
  total: 0,
  presenceRate: null,
});

/** Fills the total and the rate from the four counts. */
const closeCounts = (counts: AttendanceCounts): AttendanceCounts => {
  counts.total = counts.present + counts.absent + counts.late + counts.excused;
  counts.presenceRate =
    counts.total === 0
      ? null
      : Math.round(((counts.present + counts.late) / counts.total) * 1000) / 10;
  return counts;
};

/** The first and last day of a school year `2026-2027`: August to July, as everywhere. */
const yearBounds = (schoolYear: string) => {
  const first = Number(schoolYear.slice(0, 4));
  return { from: `${first}-08-01`, to: `${first + 1}-07-31` };
};

export class StatisticsService {
  /**
   * How many students are enrolled in each class of a sub-school for a school year, by gender.
   * Every active (non-archived) enrollment counts, whatever its status, and a class nobody
   * joined shows zeros.
   */
  async enrollment(subSchoolId: string, year?: string): Promise<EnrollmentStatistics> {
    const schoolYear = year ?? schoolYearOf(new Date());

    const rows = await db
      .select({
        classId: classes.id,
        name: classes.name,
        gradeLevel: classes.gradeLevel,
        male: sql<number>`count(*) filter (where ${students.gender} = 'male')::int`,
        female: sql<number>`count(*) filter (where ${students.gender} = 'female')::int`,
      })
      .from(classes)
      .leftJoin(
        enrollments,
        and(
          eq(enrollments.classId, classes.id),
          eq(enrollments.schoolYear, schoolYear),
          isActiveEnrollment(),
        ),
      )
      .leftJoin(students, eq(students.id, enrollments.studentId))
      .where(eq(classes.subSchoolId, subSchoolId))
      .groupBy(classes.id, classes.name, classes.gradeLevel)
      .orderBy(asc(classes.gradeLevel), asc(classes.name));

    const totals = empty();
    const levels = new Map<string | null, LevelEnrollment>();
    const byClass: ClassEnrollment[] = [];

    for (const row of rows) {
      const count: GenderCount = {
        male: row.male,
        female: row.female,
        total: row.male + row.female,
      };
      byClass.push({ classId: row.classId, name: row.name, ...count });
      add(totals, count);

      const level = levels.get(row.gradeLevel) ?? {
        gradeLevel: row.gradeLevel,
        classes: 0,
        ...empty(),
      };
      level.classes += 1;
      add(level, count);
      levels.set(row.gradeLevel, level);
    }

    return { schoolYear, totals, byLevel: [...levels.values()], byClass };
  }

  /**
   * The attendance of the students of a sub-school over a school year, by class and by month. A
   * student counts in the class they were enrolled in that year, whatever class the record names:
   * it is optional on the record. Every record counts, those of a day and those of a course, as on
   * the attendance page; the rate is of records, not of days.
   */
  async attendance(subSchoolId: string, year?: string): Promise<AttendanceStatistics> {
    const schoolYear = year ?? schoolYearOf(new Date());
    const { from, to } = yearBounds(schoolYear);

    const inYear = and(
      eq(studentAttendances.subSchoolId, subSchoolId),
      between(studentAttendances.date, from, to),
    );
    const enrolledThatYear = and(
      eq(enrollments.studentId, studentAttendances.studentId),
      eq(enrollments.schoolYear, schoolYear),
      isActiveEnrollment(),
    );
    const counted = (status: 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED') =>
      sql<number>`count(${studentAttendances.id}) filter (where ${studentAttendances.status} = ${status})::int`;

    const [classRows, monthRows] = await Promise.all([
      db
        .select({
          classId: classes.id,
          name: classes.name,
          gradeLevel: classes.gradeLevel,
          present: counted('PRESENT'),
          absent: counted('ABSENT'),
          late: counted('LATE'),
          excused: counted('EXCUSED'),
        })
        .from(classes)
        .leftJoin(
          enrollments,
          and(
            eq(enrollments.classId, classes.id),
            eq(enrollments.schoolYear, schoolYear),
            isActiveEnrollment(),
          ),
        )
        .leftJoin(
          studentAttendances,
          and(
            eq(studentAttendances.studentId, enrollments.studentId),
            eq(studentAttendances.subSchoolId, subSchoolId),
            between(studentAttendances.date, from, to),
          ),
        )
        .where(eq(classes.subSchoolId, subSchoolId))
        .groupBy(classes.id, classes.name, classes.gradeLevel)
        .orderBy(asc(classes.gradeLevel), asc(classes.name)),
      db
        .select({
          month: sql<string>`to_char(${studentAttendances.date}, 'YYYY-MM')`,
          present: counted('PRESENT'),
          absent: counted('ABSENT'),
          late: counted('LATE'),
          excused: counted('EXCUSED'),
        })
        .from(studentAttendances)
        .innerJoin(enrollments, enrolledThatYear)
        .innerJoin(
          classes,
          and(eq(classes.id, enrollments.classId), eq(classes.subSchoolId, subSchoolId)),
        )
        .where(inYear)
        .groupBy(sql`to_char(${studentAttendances.date}, 'YYYY-MM')`)
        .orderBy(sql`to_char(${studentAttendances.date}, 'YYYY-MM')`),
    ]);

    const totals = noCounts();
    const byClass = classRows.map((row) => {
      const counts = closeCounts({ ...noCounts(), ...pick(row) });
      totals.present += counts.present;
      totals.absent += counts.absent;
      totals.late += counts.late;
      totals.excused += counts.excused;
      return { classId: row.classId, name: row.name, gradeLevel: row.gradeLevel, ...counts };
    });
    const byMonth = monthRows.map((row) => ({
      month: row.month,
      ...closeCounts({ ...noCounts(), ...pick(row) }),
    }));

    return { schoolYear, from, to, totals: closeCounts(totals), byClass, byMonth };
  }
}

const pick = (row: Pick<AttendanceCounts, 'present' | 'absent' | 'late' | 'excused'>) => ({
  present: row.present,
  absent: row.absent,
  late: row.late,
  excused: row.excused,
});
