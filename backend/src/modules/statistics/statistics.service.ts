import { and, asc, eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import { classes, enrollments, isActiveEnrollment, students } from '@/db/schema';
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

export class StatisticsService {
  /**
   * How many students are enrolled in each class of a sub-school for a school year, by gender.
   * Every non-archived enrollment counts, and a class nobody joined shows zeros. The status is
   * left out on purpose: nothing sets an enrollment to `complete` today, so filtering on it
   * would count nobody; this is the place to filter again once something does.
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
}
