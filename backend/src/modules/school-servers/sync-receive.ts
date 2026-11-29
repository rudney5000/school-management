import { eq, sql, type SQL } from 'drizzle-orm';
import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core';
import { db } from '@/db';
import {
  academicPeriods,
  classCourses,
  classes,
  courses,
  enrollments,
  events,
  examResults,
  exams,
  grades,
  parentStudents,
  parents,
  schedules,
  schoolServers,
  studentAttendances,
  students,
  teacherAttendances,
  teacherSchools,
  teachers,
  userIdentifiers,
  users,
  workers,
} from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** A row of the table `alias` belongs to the campus `c`: how to tell, per table. */
type CampusRule = (alias: string, c: string) => SQL;

const own: CampusRule = (a, c) => sql`${sql.raw(a)}.sub_school_id = ${c}`;
const through =
  (table: string, column: string): CampusRule =>
  (a, c) =>
    sql`EXISTS (SELECT 1 FROM ${sql.identifier(table)} x
                WHERE x.id = ${sql.raw(a)}.${sql.identifier(column)} AND x.sub_school_id = ${c})`;
const teacherOfCampus = (teacherId: SQL, c: string) =>
  sql`EXISTS (SELECT 1 FROM teacher_schools ts WHERE ts.teacher_id = ${teacherId} AND ts.sub_school_id = ${c})`;
/** An account of one of the campus's people, never a super-admin (they stay in the cloud). */
const accountOfCampus: CampusRule = (a, c) => sql`
  ${sql.raw(a)}.role <> 'super_admin' AND (
    ${through('workers', 'worker_id')(a, c)}
    OR ${through('students', 'student_id')(a, c)}
    OR ${through('parents', 'parent_id')(a, c)}
    OR ${teacherOfCampus(sql.raw(`${a}.teacher_id`), c)}
  )`;

/**
 * The campus's own data, which its server sends (ADR-011, family 1), with how
 * each row is tied to the campus. A row the server sends must be its campus's
 * before the change (or new) and after it.
 */
export const SYNCED_TABLES: Record<string, { table: PgTable; campus: CampusRule }> = {
  workers: { table: workers, campus: own },
  teachers: { table: teachers, campus: (a, c) => teacherOfCampus(sql.raw(`${a}.id`), c) },
  teacher_schools: { table: teacherSchools, campus: own },
  parents: { table: parents, campus: own },
  students: { table: students, campus: own },
  parent_students: {
    table: parentStudents,
    campus: (a, c) =>
      sql`${through('students', 'student_id')(a, c)} AND ${through('parents', 'parent_id')(a, c)}`,
  },
  users: { table: users, campus: accountOfCampus },
  user_identifiers: {
    table: userIdentifiers,
    campus: (a, c) =>
      sql`EXISTS (SELECT 1 FROM users u WHERE u.id = ${sql.raw(a)}.user_id AND ${accountOfCampus('u', c)})`,
  },
  academic_periods: { table: academicPeriods, campus: own },
  courses: { table: courses, campus: own },
  classes: { table: classes, campus: own },
  class_courses: { table: classCourses, campus: through('classes', 'class_id') },
  enrollments: { table: enrollments, campus: through('students', 'student_id') },
  schedules: { table: schedules, campus: own },
  events: { table: events, campus: own },
  exams: { table: exams, campus: own },
  exam_results: { table: examResults, campus: through('exams', 'exam_id') },
  grades: { table: grades, campus: own },
  student_attendances: { table: studentAttendances, campus: own },
  teacher_attendances: { table: teacherAttendances, campus: own },
};

export type SyncEntry = {
  seq: number;
  table: string;
  /** The row's id; null for a table keyed by several columns. */
  rowId: string | null;
  op: 'upsert' | 'delete';
  /** The row under its column names, as the school's outbox recorded it. */
  row: Record<string, unknown>;
  version: number;
};

const refuse = (reason: string) => new AppError('FORBIDDEN', `Changement refusé : ${reason}`, 403);

/** The columns a table is keyed by: its id, or its composite key. */
function keyOf(table: PgTable): string[] {
  const config = getTableConfig(table);
  const composite = config.primaryKeys[0]?.columns.map((column) => column.name);
  return composite ?? config.columns.filter((column) => column.primary).map((c) => c.name);
}

/** `(t.key…) IN (…)` for the rows the entries name. */
function rowsNamed(key: string[], entries: SyncEntry[]): SQL {
  const tuples = entries.map(
    (entry) =>
      sql`(${sql.join(
        key.map((column) => sql`${entry.row[column]}`),
        sql`, `,
      )})`,
  );
  const columns = sql.join(
    key.map((column) => sql`t.${sql.identifier(column)}`),
    sql`, `,
  );
  return sql`(${columns}) IN (${sql.join(tuples, sql`, `)})`;
}

/** Refuses if any of these rows, as they stand now, is not the campus's. */
async function assertCampusRows(
  tx: Tx,
  name: string,
  subSchoolId: string,
  entries: SyncEntry[],
): Promise<void> {
  const { table, campus } = SYNCED_TABLES[name];
  const found = await tx.execute(
    sql`SELECT 1 FROM ${sql.identifier(name)} t
        WHERE ${rowsNamed(keyOf(table), entries)} AND NOT (${campus('t', subSchoolId)})
        LIMIT 1`,
  );
  if (found.length > 0) throw refuse(`${name} : une ligne n'appartient pas à ce campus`);
}

/** Refuses a row pointing to another campus's student, class, course… */
async function assertReferencesWithinCampus(
  tx: Tx,
  name: string,
  subSchoolId: string,
  upserts: SyncEntry[],
): Promise<void> {
  for (const fk of getTableConfig(SYNCED_TABLES[name].table).foreignKeys) {
    const ref = fk.reference();
    if (ref.columns.length !== 1) continue;
    const target = getTableConfig(ref.foreignTable);
    if (!target.columns.some((column) => column.name === 'sub_school_id')) continue;
    const column = ref.columns[0].name;
    const values = [...new Set(upserts.map((e) => e.row[column]).filter((v) => v != null))];
    if (values.length === 0) continue;

    const outside = await tx.execute(
      sql`SELECT 1 FROM ${sql.identifier(target.name)}
          WHERE ${sql.identifier(ref.foreignColumns[0].name)} IN (${sql.join(
            values.map((value) => sql`${value}::uuid`),
            sql`, `,
          )}) AND sub_school_id <> ${subSchoolId}
          LIMIT 1`,
    );
    if (outside.length > 0) {
      throw refuse(`${name}.${column} désigne une ligne de ${target.name} d'un autre campus`);
    }
  }
}

/** Writes one change as the school made it: the whole row, or its removal. */
async function apply(tx: Tx, entry: SyncEntry): Promise<void> {
  const { table } = SYNCED_TABLES[entry.table];
  const ident = sql.identifier(entry.table);
  const key = keyOf(table);

  if (entry.op === 'delete') {
    await tx.execute(sql`DELETE FROM ${ident} t WHERE ${rowsNamed(key, [entry])}`);
    return;
  }

  const others = getTableConfig(table)
    .columns.map((column) => column.name)
    .filter((column) => !key.includes(column));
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
  // numeric, strings into dates…), as the row was on the school's server.
  await tx.execute(sql`
    INSERT INTO ${ident}
    SELECT * FROM jsonb_populate_record(NULL::${ident}, ${JSON.stringify(entry.row)}::jsonb)
    ON CONFLICT (${keyList}) ${update}`);
}

/** A database refusal (a missing exam, a duplicate…) is the batch's fault, not an outage. */
function asRefusal(error: unknown): unknown {
  const cause = ((error as { cause?: unknown }).cause ?? error) as {
    code?: string;
    message?: string;
  };
  if (cause.code && /^23/.test(cause.code)) {
    return new AppError(
      'CONFLICT',
      `Changement refusé par la base : ${cause.message ?? cause.code}`,
      409,
    );
  }
  return error;
}

/**
 * Applies a batch of a school server's changes (ADR-012), in one transaction:
 * all of it, or nothing. Every entry is applied, even one numbered below what
 * came before: a change may get its number before another yet be saved after
 * it, and skipping it would lose it. That is safe since each entry is a whole
 * row and, for one row, entries always come in the order the changes
 * happened (the row is locked while it changes). Sent twice, a batch leaves
 * the same rows.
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
  for (const entry of entries) {
    const hasId = keyOf(SYNCED_TABLES[entry.table].table).join() === 'id';
    if ((hasId ? entry.row.id : null) !== entry.rowId) {
      throw refuse(`${entry.table} : identifiant incohérent`);
    }
  }

  const byTable = (rows: SyncEntry[]) =>
    Object.keys(SYNCED_TABLES)
      .map((name) => [name, rows.filter((entry) => entry.table === name)] as const)
      .filter(([, ofTable]) => ofTable.length > 0);

  return db.transaction(async (tx) => {
    // Locked: two batches of one server are applied one after the other.
    const [current] = await tx
      .select({ lastReceivedSeq: schoolServers.lastReceivedSeq })
      .from(schoolServers)
      .where(eq(schoolServers.id, server.id))
      .for('update');

    // Before: nothing of another campus may be overwritten or removed.
    for (const [name, ofTable] of byTable(entries)) {
      await assertCampusRows(tx, name, server.subSchoolId, ofTable);
      const upserts = ofTable.filter((entry) => entry.op === 'upsert');
      if (upserts.length > 0) {
        await assertReferencesWithinCampus(tx, name, server.subSchoolId, upserts);
      }
    }

    try {
      // The rows keep the school's versions (see migration 0019).
      await tx.execute(sql`SET LOCAL ecolinga.applying_sync = 'on'`);
      for (const entry of entries) await apply(tx, entry);
    } catch (error) {
      throw asRefusal(error);
    }

    // After: what the batch wrote is the campus's.
    for (const [name, ofTable] of byTable(entries.filter((entry) => entry.op === 'upsert'))) {
      await assertCampusRows(tx, name, server.subSchoolId, ofTable);
    }

    const acknowledgedSeq = Math.max(current.lastReceivedSeq, entries[entries.length - 1].seq);
    await tx
      .update(schoolServers)
      .set({ lastReceivedSeq: acknowledgedSeq })
      .where(eq(schoolServers.id, server.id));
    return { acknowledgedSeq };
  });
}

/** The highest entry the cloud has applied from this server: for information. */
export async function syncCursor(serverId: string): Promise<{ acknowledgedSeq: number }> {
  const [server] = await db
    .select({ lastReceivedSeq: schoolServers.lastReceivedSeq })
    .from(schoolServers)
    .where(eq(schoolServers.id, serverId));
  return { acknowledgedSeq: server?.lastReceivedSeq ?? 0 };
}
