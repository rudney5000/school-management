import { index, jsonb, pgTable, timestamp, uuid } from 'drizzle-orm/pg-core';
import { schools } from './school';
import { subSchools } from './subSchool';
import { users } from './users';

/**
 * The grading scale of a group (subSchoolId null) or of one of its sub-schools.
 * Rows are only added: the latest one applies, the older ones say who changed
 * what and when.
 */
export const gradingScales = pgTable(
  'grading_scales',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    schoolId: uuid('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    subSchoolId: uuid('sub_school_id').references(() => subSchools.id, { onDelete: 'cascade' }),
    /** null: no scale of its own any more, the one above applies. */
    settings: jsonb('settings'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    byOwner: index('idx_grading_scales_owner').on(t.schoolId, t.subSchoolId, t.createdAt),
  }),
);
