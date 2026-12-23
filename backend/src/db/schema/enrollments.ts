import { pgTable, uuid, timestamp, uniqueIndex, varchar } from 'drizzle-orm/pg-core';
import { isNull, relations, sql } from 'drizzle-orm';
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
