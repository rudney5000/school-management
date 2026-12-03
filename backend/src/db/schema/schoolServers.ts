import {
  bigint,
  integer,
  pgTable,
  uuid,
  varchar,
  timestamp,
  index,
  jsonb,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { subSchools } from './subSchool';
import { users } from './users';

/**
 * A campus's own server (ADR-013): a PC of the school that runs EcoLinga and
 * syncs with the cloud. It authenticates with its own token, of which only a
 * hash is kept. Active until revoked; one active server per campus.
 */
export const schoolServers = pgTable(
  'school_servers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    subSchoolId: uuid('sub_school_id')
      .notNull()
      .references(() => subSchools.id, { onDelete: 'cascade' }),
    tokenHash: varchar('token_hash', { length: 64 }).notNull(),
    machineName: varchar('machine_name', { length: 120 }),
    version: varchar('version', { length: 40 }),
    activatedAt: timestamp('activated_at').notNull().defaultNow(),
    lastSeenAt: timestamp('last_seen_at'),
    /**
     * The last outbox entry applied from this server (ADR-012): anything at or
     * below it was received already, so a batch sent twice changes nothing.
     */
    lastReceivedSeq: bigint('last_received_seq', { mode: 'number' }).notNull().default(0),
    /**
     * What the server last said about its own backlog (ADR-012): changes made at
     * the school that the cloud has not received yet. A report, not a count the
     * cloud makes: it is as old as `reportedAt`, and nothing while the server is
     * out of reach.
     */
    pendingChanges: integer('pending_changes'),
    pendingOldestAt: timestamp('pending_oldest_at'),
    /** Pending changes per table: `{ "grades": 180, "student_attendances": 25 }`. */
    pendingByTable: jsonb('pending_by_table').$type<Record<string, number>>(),
    reportedAt: timestamp('reported_at'),
    revokedAt: timestamp('revoked_at'),
    revokedBy: uuid('revoked_by').references(() => users.id, { onDelete: 'set null' }),
  },
  (table) => ({
    tokenHash: uniqueIndex('idx_school_servers_token_hash').on(table.tokenHash),
    oneActivePerCampus: uniqueIndex('idx_school_servers_one_active')
      .on(table.subSchoolId)
      .where(sql`${table.revokedAt} IS NULL`),
  }),
);

/**
 * A one-time code that turns a PC into a campus's server (ADR-013 D4). Only its
 * hash is kept: the code is shown once, to whoever generated it.
 */
export const serverActivationCodes = pgTable(
  'server_activation_codes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    subSchoolId: uuid('sub_school_id')
      .notNull()
      .references(() => subSchools.id, { onDelete: 'cascade' }),
    codeHash: varchar('code_hash', { length: 64 }).notNull(),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    expiresAt: timestamp('expires_at').notNull(),
    usedAt: timestamp('used_at'),
    // Generating a new code cancels the one still pending.
    cancelledAt: timestamp('cancelled_at'),
    serverId: uuid('server_id').references(() => schoolServers.id, { onDelete: 'set null' }),
  },
  (table) => ({
    codeHash: uniqueIndex('idx_server_activation_codes_hash').on(table.codeHash),
    bySubSchool: index('idx_server_activation_codes_sub_school').on(table.subSchoolId),
  }),
);

/**
 * Every time the cloud handed a campus's data to its server (ADR-013 D4): the
 * export carries password hashes, so each one is recorded.
 */
export const schoolServerExports = pgTable(
  'school_server_exports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    serverId: uuid('server_id')
      .notNull()
      .references(() => schoolServers.id, { onDelete: 'cascade' }),
    subSchoolId: uuid('sub_school_id')
      .notNull()
      .references(() => subSchools.id, { onDelete: 'cascade' }),
    exportedAt: timestamp('exported_at').notNull().defaultNow(),
    /** Rows per table, to see what left without keeping a copy of it. */
    rowCounts: jsonb('row_counts').$type<Record<string, number>>().notNull(),
  },
  (table) => ({
    byServer: index('idx_school_server_exports_server').on(table.serverId),
  }),
);
