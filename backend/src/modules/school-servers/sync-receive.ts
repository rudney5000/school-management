import { eq, sql } from 'drizzle-orm';
import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core';
import { db } from '@/db';
import { grades, schoolServers, studentAttendances } from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';

/** The tables a school's server sends: attendance and grades first (ADR-011). */
export const SYNCED_TABLES: Record<string, PgTable> = {
  grades,
  student_attendances: studentAttendances,
};

export type SyncEntry = {
  seq: number;
  table: string;
  rowId: string;
  op: 'upsert' | 'delete';
  /** The row under its column names, as the school's outbox recorded it. */
  row: Record<string, unknown>;
  version: number;
};

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** `IN (…)` over uuids: drizzle spreads a JS array into separate parameters. */
const uuidList = (values: unknown[]) =>
  sql.join(
    values.map((value) => sql`${value}::uuid`),
    sql`, `,
  );

const refuse = (reason: string) => new AppError('FORBIDDEN', `Changement refusé : ${reason}`, 403);

const hasCampusColumn = (table: PgTable) =>
  getTableConfig(table).columns.some((column) => column.name === 'sub_school_id');

/**
 * Refuses, before anything is written, a change that would reach outside the
 * server's campus: a row of another campus, one already in the cloud under
 * another campus, or one pointing to another campus's student, class, course…
 */
async function assertWithinCampus(
  tx: Tx,
  subSchoolId: string,
  table: PgTable,
  entries: SyncEntry[],
): Promise<void> {
  const name = getTableConfig(table).name;

  for (const entry of entries) {
    if (entry.row.id !== entry.rowId)
      throw refuse(`${name} ${entry.rowId} : identifiant incohérent`);
    if (entry.row.sub_school_id !== subSchoolId) {
      throw refuse(`${name} ${entry.rowId} appartient à un autre campus`);
    }
  }

  const ids = entries.map((entry) => entry.rowId);
  const elsewhere = await tx.execute<{ id: string }>(
    sql`SELECT id FROM ${sql.identifier(name)}
        WHERE id IN (${uuidList(ids)}) AND sub_school_id <> ${subSchoolId}`,
  );
  if (elsewhere.length > 0) throw refuse(`${name} ${elsewhere[0].id} appartient à un autre campus`);

  const upserts = entries.filter((entry) => entry.op === 'upsert');
  for (const fk of getTableConfig(table).foreignKeys) {
    const ref = fk.reference();
    if (ref.columns.length !== 1 || !hasCampusColumn(ref.foreignTable)) continue;
    const column = ref.columns[0].name;
    const values = [...new Set(upserts.map((e) => e.row[column]).filter((v) => v != null))];
    if (values.length === 0) continue;

    const target = getTableConfig(ref.foreignTable).name;
    const outside = await tx.execute<{ id: string }>(
      sql`SELECT ${sql.identifier(ref.foreignColumns[0].name)} AS id FROM ${sql.identifier(target)}
          WHERE ${sql.identifier(ref.foreignColumns[0].name)} IN (${uuidList(values)})
            AND sub_school_id <> ${subSchoolId}`,
    );
    if (outside.length > 0) {
      throw refuse(`${name}.${column} désigne ${target} ${outside[0].id}, d'un autre campus`);
    }
  }
}

/** Writes one change as the school made it: the whole row, or its removal. */
async function apply(tx: Tx, subSchoolId: string, table: PgTable, entry: SyncEntry): Promise<void> {
  const name = getTableConfig(table).name;
  const ident = sql.identifier(name);

  if (entry.op === 'delete') {
    await tx.execute(
      sql`DELETE FROM ${ident} WHERE id = ${entry.rowId} AND sub_school_id = ${subSchoolId}`,
    );
    return;
  }

  const columns = getTableConfig(table)
    .columns.map((column) => column.name)
    .filter((column) => column !== 'id');
  const list = sql.join(
    columns.map((column) => sql.identifier(column)),
    sql`, `,
  );
  const incoming = sql.join(
    columns.map((column) => sql`EXCLUDED.${sql.identifier(column)}`),
    sql`, `,
  );
  // PostgreSQL turns each JSON value into its column's type (numbers into
  // numeric, strings into dates…), as the row was on the school's server.
  await tx.execute(sql`
    INSERT INTO ${ident}
    SELECT * FROM jsonb_populate_record(NULL::${ident}, ${JSON.stringify(entry.row)}::jsonb)
    ON CONFLICT (id) DO UPDATE SET (${list}) = ROW(${incoming})`);
}

/**
 * Applies a batch of a school server's changes (ADR-012), in one transaction:
 * all of it, or nothing. Entries already received are skipped, so a batch
 * sent again after a cut changes nothing. Returns the last entry applied, for
 * the server to resume from.
 */
export async function receiveSync(
  server: { id: string; subSchoolId: string },
  entries: SyncEntry[],
): Promise<{ acknowledgedSeq: number }> {
  for (let i = 1; i < entries.length; i += 1) {
    if (entries[i].seq <= entries[i - 1].seq) {
      throw new AppError('VALIDATION_ERROR', 'Les changements doivent être dans leur ordre', 400);
    }
  }

  return db.transaction(async (tx) => {
    // Locked: two batches of one server are applied one after the other.
    const [current] = await tx
      .select({ lastReceivedSeq: schoolServers.lastReceivedSeq })
      .from(schoolServers)
      .where(eq(schoolServers.id, server.id))
      .for('update');
    const fresh = entries.filter((entry) => entry.seq > current.lastReceivedSeq);
    if (fresh.length === 0) return { acknowledgedSeq: current.lastReceivedSeq };

    for (const [name, table] of Object.entries(SYNCED_TABLES)) {
      const ofTable = fresh.filter((entry) => entry.table === name);
      if (ofTable.length > 0) await assertWithinCampus(tx, server.subSchoolId, table, ofTable);
    }

    // The rows keep the school's versions (see migration 0019).
    await tx.execute(sql`SET LOCAL ecolinga.applying_sync = 'on'`);
    for (const entry of fresh) {
      await apply(tx, server.subSchoolId, SYNCED_TABLES[entry.table], entry);
    }

    const acknowledgedSeq = fresh[fresh.length - 1].seq;
    await tx
      .update(schoolServers)
      .set({ lastReceivedSeq: acknowledgedSeq })
      .where(eq(schoolServers.id, server.id));
    return { acknowledgedSeq };
  });
}

/** Where a server's sending resumes: the last entry the cloud applied. */
export async function syncCursor(serverId: string): Promise<{ acknowledgedSeq: number }> {
  const [server] = await db
    .select({ lastReceivedSeq: schoolServers.lastReceivedSeq })
    .from(schoolServers)
    .where(eq(schoolServers.id, serverId));
  return { acknowledgedSeq: server?.lastReceivedSeq ?? 0 };
}
