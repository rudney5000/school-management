import { index, jsonb, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import type { ChangeSubject } from './changeRequests';

/** The fields of a record that changed, with their values as text. */
export type HistoryValues = Record<string, string | null>;

/**
 * What became of each grade and student attendance: who wrote it, when, and its
 * value before and after (ADR-014). Written by database triggers, in the same
 * transaction as the change, and append-only: the database refuses to change or
 * remove an entry. A school's server sends its entries to the cloud, which keeps
 * its own copy.
 *
 * No foreign keys: an entry outlives the record, the account and their names.
 */
export const dataHistory = pgTable(
  'data_history',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    subSchoolId: uuid('sub_school_id').notNull(),
    tableName: varchar('table_name', { length: 64 }).notNull(),
    rowId: uuid('row_id').notNull(),
    action: varchar('action', { length: 10, enum: ['create', 'update', 'delete'] }).notNull(),
    subject: jsonb('subject').$type<ChangeSubject>().notNull(),
    /** Null for a creation. */
    before: jsonb('before').$type<HistoryValues>(),
    /** Null for a removal. */
    after: jsonb('after').$type<HistoryValues>(),
    /** Who is answerable for it; null when no account is known. */
    actorId: uuid('actor_id'),
    actorName: varchar('actor_name', { length: 255 }),
    actorRole: varchar('actor_role', { length: 20 }),
    /** The request it came from, when asked from outside the school. */
    changeRequestId: uuid('change_request_id'),
    /** Why a grade of a closed period was corrected (ADR-010 D5). */
    reason: text('reason'),
    /** The director who allowed a request that was in conflict. */
    approvedByName: varchar('approved_by_name', { length: 255 }),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => ({
    byCampus: index('idx_data_history_campus').on(table.subSchoolId, table.createdAt),
  }),
);
