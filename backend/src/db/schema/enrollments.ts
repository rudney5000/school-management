import { pgTable, uuid, timestamp, uniqueIndex, varchar } from 'drizzle-orm/pg-core';
import { and, isNull, relations, sql } from 'drizzle-orm';
import { students } from '@/db/schema/students';
import { classes } from '@/db/schema/classes';
import { enrollmentOutcomeEnum, enrollmentStatusEnum } from '@/db/schema/enums';
import { schoolYearOf } from '@/shared/utils/school-year';

export const enrollments = pgTable(
  'enrollments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    studentId: uuid('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'cascade' }),
    classId: uuid('class_id')
      .notNull()
      .references(() => classes.id, { onDelete: 'cascade' }),
    enrollmentDate: timestamp('enrollment_date').notNull().defaultNow(),
    /**
     * `2026-2027`: the year the student is in this class for. A class lasts from year to year,
     * its students do not, so the year is on the enrollment. Set when the row is written, to the
     * year of today.
     */
    schoolYear: varchar('school_year', { length: 9 })
      .notNull()
      .$defaultFn(() => schoolYearOf(new Date())),
    status: enrollmentStatusEnum('status').notNull().default('draft'),
    /**
     * What became of the student at the end of the year of this enrollment, set by the year-end
     * promotion: moved up, repeated, graduated or left. Empty while the year is not decided.
     */
    outcome: enrollmentOutcomeEnum('outcome'),
    // Set when the enrollment is removed: the row stays, so the student keeps
    // their history and the removal syncs like any other change (ADR-011).
    archivedAt: timestamp('archived_at'),
  },
  (table) => ({
    // One active enrollment per student, class and year: an archived one must not stop the
    // student from being enrolled in the same class again, and a student who repeats a year
    // is in the same class twice, a year apart.
    idx_enrollment_unique: uniqueIndex('idx_enrollment_unique')
      .on(table.studentId, table.classId, table.schoolYear)
      .where(sql`${table.archivedAt} IS NULL`),
  }),
);

/**
 * Enrollments still in effect. Every read of enrollments filters with it: an
 * archived enrollment is gone for the app, and only kept for history and sync.
 */
export const isActiveEnrollment = () => isNull(enrollments.archivedAt);

/**
 * The enrollments that count today: for each student, those of the latest school year that is not
 * after the current one. An enrollment made ahead of time (the year-end promotion) does not count
 * until its year begins, a year gone by stops counting once the student is enrolled in a later one,
 * and a student not enrolled again yet stays in their last class. Use it, not
 * `isActiveEnrollment`, wherever the question is "where is the student now". It reads the table
 * unaliased, as a correlated subquery.
 */
export const isCurrentEnrollment = (today = new Date()) =>
  and(
    isActiveEnrollment(),
    sql`${enrollments.schoolYear} = (
      SELECT max(latest.school_year) FROM enrollments latest
      WHERE latest.student_id = ${enrollments.studentId}
        AND latest.archived_at IS NULL
        AND latest.school_year <= ${schoolYearOf(today)}
    )`,
  );

export const enrollmentsRelations = relations(enrollments, ({ one }) => ({
  student: one(students, {
    fields: [enrollments.studentId],
    references: [students.id],
  }),
  class: one(classes, {
    fields: [enrollments.classId],
    references: [classes.id],
  }),
}));

/**
 * The enrollments a class had in a school year, for what belongs to that year: a period, an exam.
 * For each student, the latest enrollment of that year or before it, so that a student who moved
 * on keeps their old class for the years they were in it, and one enrolled ahead (the year-end
 * promotion) is not counted yet. A student whose enrollments all come after the year, because the
 * records were entered late, is counted in the earliest. Reads the table unaliased, as a
 * correlated subquery.
 */
export const isEnrollmentOfYear = (year: string) =>
  and(
    isActiveEnrollment(),
    sql`${enrollments.schoolYear} = COALESCE(
      (
        SELECT max(known.school_year) FROM enrollments known
        WHERE known.student_id = ${enrollments.studentId}
          AND known.archived_at IS NULL
          AND known.school_year <= ${year}
      ),
      (
        SELECT min(known.school_year) FROM enrollments known
        WHERE known.student_id = ${enrollments.studentId}
          AND known.archived_at IS NULL
      )
    )`,
  );
