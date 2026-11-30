import {
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { subSchools } from './subSchool';

export const changeRequestStatusEnum = pgEnum('change_request_status', [
  'pending',
  'applied',
  'conflict',
  'rejected',
]);

/** What a request asks of each field: the value it saw, and the one it wants. */
export type RequestedChanges = Record<string, { from: unknown; to: unknown }>;

/**
 * Which record a request is about, in words, as it stood when it was asked: it
 * stays readable once the row is gone.
 */
export type ChangeSubject = {
  studentName: string;
  courseName: string | null;
  /** A grade's period and kind. */
  periodName?: string;
  gradeType?: string;
  /** An attendance's day (YYYY-MM-DD). */
  date?: string;
};

/**
 * A change asked from outside the school (ADR-010 D3, ADR-012 point 6): it
 * overwrites nothing. Created in the cloud, decided by the campus's server,
 * which sends the decision back.
 *
 * `requestedBy` and `decidedBy` have no foreign key: the account may exist on
 * one side only (a super-admin never leaves the cloud), so the name is kept too.
 */
export const changeRequests = pgTable(
  'change_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    subSchoolId: uuid('sub_school_id')
      .notNull()
      .references(() => subSchools.id, { onDelete: 'cascade' }),
    tableName: varchar('table_name', { length: 64 }).notNull(),
    rowId: uuid('row_id').notNull(),
    subject: jsonb('subject').$type<ChangeSubject>().notNull(),
    changes: jsonb('changes').$type<RequestedChanges>().notNull(),
    /** The row's version when the request was made: how a conflict is told. */
    baseVersion: integer('base_version').notNull(),
    reason: text('reason').notNull(),
    status: changeRequestStatusEnum('status').notNull().default('pending'),
    requestedBy: uuid('requested_by').notNull(),
    requestedByName: varchar('requested_by_name', { length: 255 }).notNull(),
    /** Only a director's request applies without anyone's permission: they answer for it. */
    requestedByRole: varchar('requested_by_role', { length: 20 }).notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    /** Null while undecided, and when the school's server applied it by itself. */
    decidedBy: uuid('decided_by'),
    decidedByName: varchar('decided_by_name', { length: 255 }),
    decidedAt: timestamp('decided_at'),
    decisionNote: text('decision_note'),
  },
  (table) => ({
    byCampus: index('idx_change_requests_campus').on(table.subSchoolId, table.status),
  }),
);
