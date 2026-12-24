import { index, pgTable, primaryKey, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { classes } from './classes';
import { subSchools } from './subSchool';
import { users } from './users';

/**
 * A notice a teacher or the direction publishes. It is for the whole school, or for some classes
 * (`announcement_classes`): their students and parents read it. It has no answer: a talk goes
 * through the chat.
 */
export const announcements = pgTable(
  'announcements',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    subSchoolId: uuid('sub_school_id')
      .notNull()
      .references(() => subSchools.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: varchar('title', { length: 150 }).notNull(),
    body: text('body').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    idx_announcements_school: index('idx_announcements_school').on(
      table.subSchoolId,
      table.createdAt,
    ),
  }),
);

/** The classes an announcement is for. None means the whole school. */
export const announcementClasses = pgTable(
  'announcement_classes',
  {
    announcementId: uuid('announcement_id')
      .notNull()
      .references(() => announcements.id, { onDelete: 'cascade' }),
    classId: uuid('class_id')
      .notNull()
      .references(() => classes.id, { onDelete: 'cascade' }),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.announcementId, table.classId] }),
    idx_announcement_classes_class: index('idx_announcement_classes_class').on(table.classId),
  }),
);
