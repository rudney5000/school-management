import { bigserial, integer, jsonb, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

/**
 * Changes made on a school's server, waiting to go to the cloud (ADR-012).
 * Filled by database triggers, in the same transaction as the change, so no
 * write can forget it. Each entry carries the whole row: receiving it twice
 * changes nothing. `seq` orders them and lets the sending resume after an
 * outage.
 */
export const syncOutbox = pgTable('sync_outbox', {
  seq: bigserial('seq', { mode: 'number' }).primaryKey(),
  tableName: varchar('table_name', { length: 64 }).notNull(),
  /** The row's id; null for a table keyed by several columns (parent_students). */
  rowId: uuid('row_id'),
  /** `upsert`, or `delete` for a removed row, which carries its last state. */
  op: varchar('op', { length: 10 }).notNull(),
  /** The row as the database stores it (column names, not property names). */
  row: jsonb('row').notNull(),
  version: integer('version').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  sentAt: timestamp('sent_at'),
});

/**
 * This database's sync settings. `outbox` = `on` only on a school's server,
 * once its campus is imported: the cloud never fills an outbox.
 */
export const syncSettings = pgTable('sync_settings', {
  key: varchar('key', { length: 64 }).primaryKey(),
  value: varchar('value', { length: 255 }).notNull(),
});
