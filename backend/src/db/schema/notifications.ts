import { index, jsonb, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { subSchools } from './subSchool';
import { users } from './users';

export const NOTIFICATION_TYPES = [
  'document_requested',
  'document_ready',
  'document_refused',
  // Written by the database (migration 0030).
  'director_change',
  'director_warning',
  // A change asked from outside the school waits for the director; and its answer.
  'change_request_waiting',
  'change_request_decided',
  // A report was made and waits for the director or the administration.
  'report_received',
  // A teacher or the direction published an announcement for the reader's class.
  'announcement_published',
] as const;

/**
 * A message shown to one account in the application. Only what happened is
 * kept: the screen writes the sentence in the reader's language.
 */
export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    subSchoolId: uuid('sub_school_id')
      .notNull()
      .references(() => subSchools.id, { onDelete: 'cascade' }),
    type: varchar('type', { length: 40, enum: NOTIFICATION_TYPES }).notNull(),
    params: jsonb('params').$type<Record<string, string>>().notNull(),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ byUser: index('idx_notifications_user').on(t.userId, t.createdAt) }),
);
