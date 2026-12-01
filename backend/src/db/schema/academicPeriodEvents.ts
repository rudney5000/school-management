import { index, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

/**
 * When a period of grades was closed or reopened, by whom and why (ADR-010 D5).
 * Append-only: the database refuses to change or remove an entry. A school's
 * server sends its entries to the cloud. No foreign keys: an entry outlives the
 * period, the account and their names.
 */
export const academicPeriodEvents = pgTable(
  'academic_period_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    subSchoolId: uuid('sub_school_id').notNull(),
    academicPeriodId: uuid('academic_period_id').notNull(),
    periodName: varchar('period_name', { length: 100 }).notNull(),
    action: varchar('action', { length: 10, enum: ['close', 'reopen'] }).notNull(),
    /** Asked for to reopen; optional to close. */
    reason: text('reason'),
    actorId: uuid('actor_id'),
    actorName: varchar('actor_name', { length: 255 }),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => ({
    byPeriod: index('idx_academic_period_events_period').on(
      table.academicPeriodId,
      table.createdAt,
    ),
  }),
);
