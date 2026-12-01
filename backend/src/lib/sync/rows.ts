import { sql, type SQL } from 'drizzle-orm';
import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core';
import type { db } from '@/db';

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** A row under its column names, as `to_jsonb` writes it. */
export type SyncedRow = Record<string, unknown>;

/** The columns a table is keyed by: its id, or its composite key. */
export function keyOf(table: PgTable): string[] {
  const config = getTableConfig(table);
  const composite = config.primaryKeys[0]?.columns.map((column) => column.name);
  return composite ?? config.columns.filter((column) => column.primary).map((c) => c.name);
}

/** `(t.key…) IN (…)` for these rows. */
export function rowsNamed(key: string[], rows: SyncedRow[]): SQL {
  const tuples = rows.map(
    (row) =>
      sql`(${sql.join(
        key.map((column) => sql`${row[column]}`),
        sql`, `,
      )})`,
  );
  const columns = sql.join(
    key.map((column) => sql`t.${sql.identifier(column)}`),
    sql`, `,
  );
  return sql`(${columns}) IN (${sql.join(tuples, sql`, `)})`;
}

/** Creates the row, or replaces the one with the same key: twice changes nothing. */
export async function upsertRow(tx: Tx, table: PgTable, row: SyncedRow): Promise<void> {
  const config = getTableConfig(table);
  const ident = sql.identifier(config.name);
  const key = keyOf(table);
  const others = config.columns.map((column) => column.name).filter((c) => !key.includes(c));
  const keyList = sql.join(
    key.map((column) => sql.identifier(column)),
    sql`, `,
  );
  const update =
    others.length === 0
      ? sql`DO NOTHING`
      : sql`DO UPDATE SET (${sql.join(
          others.map((column) => sql.identifier(column)),
          sql`, `,
        )}) = ROW(${sql.join(
          others.map((column) => sql`EXCLUDED.${sql.identifier(column)}`),
          sql`, `,
        )})`;
  // PostgreSQL turns each JSON value into its column's type (numbers into
  // numeric, strings into dates…), as the row was on the other side.
  await tx.execute(sql`
    INSERT INTO ${ident}
    SELECT * FROM jsonb_populate_record(NULL::${ident}, ${JSON.stringify(row)}::jsonb)
    ON CONFLICT (${keyList}) ${update}`);
}

/** Adds the row, and leaves one already there as it is. Says whether it was added. */
export async function insertOnce(tx: Tx, table: PgTable, row: SyncedRow): Promise<boolean> {
  const ident = sql.identifier(getTableConfig(table).name);
  const added = await tx.execute(sql`
    INSERT INTO ${ident}
    SELECT * FROM jsonb_populate_record(NULL::${ident}, ${JSON.stringify(row)}::jsonb)
    ON CONFLICT DO NOTHING
    RETURNING 1`);
  return added.length > 0;
}
