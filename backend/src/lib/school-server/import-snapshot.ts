import { getTableColumns, is, sql } from 'drizzle-orm';
import { getTableConfig, PgTable, type PgColumn } from 'drizzle-orm/pg-core';
import { db } from '@/db';
import * as schema from '@/db/schema';
import { subSchools, syncSettings } from '@/db/schema';
import {
  READABLE_SNAPSHOT_FORMATS,
  type CampusSnapshot,
} from '@/modules/school-servers/campus-snapshot';

type Row = Record<string, unknown>;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export class SnapshotImportError extends Error {}

export type ImportReport = {
  /** Rows written, per table. */
  imported: Record<string, number>;
  /** References to something outside the campus, emptied: `table.column` → count. */
  emptied: Record<string, number>;
  /** Rows left out because they cannot exist without what they point to. */
  dropped: Record<string, number>;
};

/** The snapshot's table names, mapped to the app's tables. */
const TABLES: Map<string, PgTable> = new Map(
  (Object.values(schema).filter((value) => is(value, PgTable)) as PgTable[]).map((table) => [
    getTableConfig(table).name,
    table,
  ]),
);

type Reference = {
  /** The row property holding the reference. */
  key: string;
  nullable: boolean;
  /** `table.column` it points to. */
  target: string;
};

/** Each table's single-column foreign keys, in terms of the row's properties. */
function referencesOf(table: PgTable): Reference[] {
  const keyOf = new Map<PgColumn, string>(
    Object.entries(getTableColumns(table)).map(([key, column]) => [column as PgColumn, key]),
  );
  return getTableConfig(table)
    .foreignKeys.map((fk) => fk.reference())
    .filter((ref) => ref.columns.length === 1)
    .map((ref) => ({
      key: keyOf.get(ref.columns[0] as PgColumn)!,
      nullable: !ref.columns[0].notNull,
      target: `${getTableConfig(ref.foreignTable).name}.${ref.foreignColumns[0].name}`,
    }));
}

/** JSON turned dates into strings and bytes into base64: both come back. */
function revive(table: PgTable, row: Row): Row {
  const out: Row = { ...row };
  for (const [key, column] of Object.entries(getTableColumns(table))) {
    const value = out[key];
    if (typeof value === 'string' && (column as PgColumn).columnType === 'PgTimestamp') {
      out[key] = new Date(value);
    }
    if (typeof value === 'string' && (column as PgColumn).getSQLType() === 'bytea') {
      out[key] = Buffer.from(value, 'base64');
    }
  }
  return out;
}

const bump = (counts: Record<string, number>, name: string) => {
  counts[name] = (counts[name] ?? 0) + 1;
};

/**
 * Makes every reference point inside the snapshot: one to a person or record
 * that stayed in the cloud (a grade entered by a super-admin, say) is emptied,
 * and a row that cannot exist without what it points to is left out, until
 * nothing changes.
 */
function closeReferences(tables: [string, PgTable, Row[]][]): ImportReport {
  const report: ImportReport = { imported: {}, emptied: {}, dropped: {} };
  const columnNameOf = (table: PgTable, key: string) =>
    (getTableColumns(table)[key] as PgColumn).name;

  for (let changed = true; changed; ) {
    changed = false;
    const present = new Map<string, Set<unknown>>();
    const valuesOf = (target: string): Set<unknown> => {
      if (!present.has(target)) {
        const [tableName, columnName] = target.split('.');
        const entry = tables.find(([name]) => name === tableName);
        const values = new Set<unknown>();
        if (entry) {
          const key = Object.entries(getTableColumns(entry[1])).find(
            ([, column]) => (column as PgColumn).name === columnName,
          )?.[0];
          if (key) for (const row of entry[2]) values.add(row[key]);
        }
        present.set(target, values);
      }
      return present.get(target)!;
    };

    for (const entry of tables) {
      const [name, table] = entry;
      const references = referencesOf(table);
      const kept: Row[] = [];
      for (const row of entry[2]) {
        let keep = true;
        for (const ref of references) {
          const value = row[ref.key];
          if (value === null || value === undefined || valuesOf(ref.target).has(value)) continue;
          if (ref.nullable) {
            row[ref.key] = null;
            bump(report.emptied, `${name}.${columnNameOf(table, ref.key)}`);
          } else {
            keep = false;
          }
          changed = true;
        }
        if (keep) kept.push(row);
        else bump(report.dropped, name);
      }
      entry[2] = kept;
    }
  }
  return report;
}

const BATCH = 500;

/**
 * Loads a campus's snapshot into this server's empty database (ADR-013 D4), in
 * one transaction: all of it, or nothing. Refuses a database that already holds
 * a campus, so setting up again never wipes changes not synced yet.
 */
export async function importCampusSnapshot(snapshot: CampusSnapshot): Promise<ImportReport> {
  if (!READABLE_SNAPSHOT_FORMATS.includes(snapshot.format)) {
    throw new SnapshotImportError(`Unsupported snapshot format ${String(snapshot.format)}`);
  }

  const tables: [string, PgTable, Row[]][] = Object.entries(snapshot.tables).map(([name, rows]) => {
    const table = TABLES.get(name);
    if (!table) throw new SnapshotImportError(`Unknown table in snapshot: ${name}`);
    return [name, table, rows.map((row) => revive(table, row))];
  });

  const report = closeReferences(tables);

  await db.transaction(async (tx: Tx) => {
    const [{ count }] = await tx.select({ count: sql<number>`count(*)::int` }).from(subSchools);
    if (count > 0) {
      throw new SnapshotImportError(
        'This database already holds a campus: importing would overwrite it',
      );
    }

    // Every reference left points inside the snapshot (closeReferences), so the
    // checks can wait: rows are written in any order, cycles included
    // (workers.user_id ↔ users.worker_id). Local to this transaction.
    await tx.execute(sql`SET LOCAL session_replication_role = replica`);

    for (const [name, table, rows] of tables) {
      for (let i = 0; i < rows.length; i += BATCH) {
        await tx.insert(table).values(rows.slice(i, i + BATCH));
      }
      report.imported[name] = rows.length;
    }

    // From now on, every change of this campus is recorded for the cloud
    // (ADR-012). The imported rows are not: triggers did not fire above.
    await tx
      .insert(syncSettings)
      .values({ key: 'outbox', value: 'on' })
      .onConflictDoUpdate({ target: syncSettings.key, set: { value: 'on' } });
  });

  return report;
}
