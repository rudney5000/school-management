import { eq, inArray, sql, type SQL } from 'drizzle-orm';
import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core';
import { db } from '@/db';
import {
  academicPeriodEvents,
  attachments,
  academicPeriods,
  changeRequests,
  classCourses,
  classes,
  courses,
  curricula,
  curriculumClasses,
  dataHistory,
  documentNumberSequences,
  documentRequests,
  documentParentShares,
  documentSignatures,
  issuedDocuments,
  enrollments,
  events,
  examResults,
  exams,
  grades,
  parentStudents,
  parents,
  reports,
  reportStatusHistory,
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
import { insertOnce, keyOf, rowsNamed, upsertRow, type Tx } from '@/lib/sync/rows';
import { ChatProvisioningService } from '@/modules/chat/chat-provisioning.service';
import { AppError } from '@/shared/errors/app-error';
import { notify } from '@/modules/notifications/notifications.service';
import { assertRowFiles } from './sync-files';
import { announce as announceRequest } from '@/modules/document-requests/document-requests.service';
import { applyRequestDecision } from '@/modules/document-requests/document-requests.sync';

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
  // Only the school's decision is taken from it (see applyDecision).
  change_requests: { table: changeRequests, campus: own },
  // What the school issues (ADR-011): the document with its frozen PDF, its
  // numbering, its signatures, what is shared with parents.
  issued_documents: { table: issuedDocuments, campus: own },
  document_number_sequences: { table: documentNumberSequences, campus: own },
  document_signatures: { table: documentSignatures, campus: own },
  document_parent_shares: {
    table: documentParentShares,
    campus: through('issued_documents', 'issued_document_id'),
  },
  // Asked in the cloud: the school only says what it decided (see the receiving).
  document_requests: { table: documentRequests, campus: own },
  // The programmes and the files the school keeps (ADR-011); an attachment belongs
  // to the campus its key names, as every upload is made under it.
  curricula: { table: curricula, campus: own },
  curriculum_classes: { table: curriculumClasses, campus: through('curricula', 'curriculum_id') },
  attachments: {
    table: attachments,
    campus: (a, c) => sql`${sql.raw(a)}.key LIKE ${`schools/${c}/%`}`,
  },
  // A report is made in the cloud or at the school and handled at the school: the
  // school may add it, and say how it was handled, never rewrite what was reported.
  reports: { table: reports, campus: own },
  report_status_history: { table: reportStatusHistory, campus: through('reports', 'report_id') },
  // Closings and reopenings: only added to, like the history.
  academic_period_events: { table: academicPeriodEvents, campus: own },
  // Only added to: the cloud's copy of an entry is never changed nor removed.
  data_history: { table: dataHistory, campus: own },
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
        WHERE ${rowsNamed(
          keyOf(table),
          entries.map((entry) => entry.row),
        )} AND NOT (${campus('t', subSchoolId)})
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

/**
 * A request is made in the cloud: the school only says what became of it. Its
 * server cannot create one, remove one, or rewrite who asked for what.
 */
type DecidedRequest = {
  requested_by: string;
  status: 'applied' | 'rejected';
  subject: { studentName?: string } | null;
  table_name: string;
  decision_note: string | null;
};

/**
 * Takes the school's decision on a request. Only a change of status counts, so a
 * batch sent again changes nothing; returns the request when this decision is
 * the one that settled it, so whoever asked is told once.
 */
async function applyDecision(
  tx: Tx,
  subSchoolId: string,
  entry: SyncEntry,
): Promise<DecidedRequest | null> {
  if (entry.op === 'delete') return null;
  const updated = await tx.execute<DecidedRequest>(sql`
    UPDATE change_requests t
    SET status = s.status, decided_by = s.decided_by, decided_by_name = s.decided_by_name,
        decided_at = s.decided_at, decision_note = s.decision_note
    FROM jsonb_populate_record(NULL::change_requests, ${JSON.stringify(entry.row)}::jsonb) s
    WHERE t.id = s.id AND t.sub_school_id = ${subSchoolId} AND t.status IS DISTINCT FROM s.status
    RETURNING t.requested_by, t.status, t.subject, t.table_name, t.decision_note`);
  const settled = updated[0];
  return settled && (settled.status === 'applied' || settled.status === 'rejected')
    ? settled
    : null;
}

/** Writes one change as the school made it: the whole row, or its removal. */
/** Only added to: the cloud's copy of an entry is never changed nor removed. */
const APPEND_ONLY = new Set(['data_history', 'academic_period_events', 'report_status_history']);

async function apply(tx: Tx, subSchoolId: string, entry: SyncEntry): Promise<void> {
  if (entry.table === 'document_requests') return; // see receiveSync
  const { table } = SYNCED_TABLES[entry.table];

  if (entry.table === 'reports') {
    // How a report was handled; a new one is added whole. What was reported stays.
    if (entry.op === 'upsert') {
      await tx.execute(sql`
        INSERT INTO reports
        SELECT * FROM jsonb_populate_record(NULL::reports, ${JSON.stringify(entry.row)}::jsonb)
        ON CONFLICT (id) DO UPDATE
        SET status = EXCLUDED.status, assigned_to_id = EXCLUDED.assigned_to_id,
            resolution_note = EXCLUDED.resolution_note, resolved_at = EXCLUDED.resolved_at,
            resolved_by_id = EXCLUDED.resolved_by_id, updated_at = EXCLUDED.updated_at
        WHERE reports.sub_school_id = ${subSchoolId}`);
    }
    return;
  }

  if (APPEND_ONLY.has(entry.table)) {
    if (entry.op === 'upsert') await insertOnce(tx, table, entry.row);
    return;
  }

  if (entry.op === 'delete') {
    await tx.execute(
      sql`DELETE FROM ${sql.identifier(entry.table)} t
          WHERE ${rowsNamed(keyOf(table), [entry.row])}`,
    );
    return;
  }
  await upsertRow(tx, table, entry.row);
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

const chatProvisioning = new ChatProvisioningService();

/**
 * Parents the school added, linked or re-enrolled join their children's class
 * chats, which live in the cloud only (ADR-011): their school's server made
 * none. After the batch, and best effort: the batch stands either way, and a
 * later one touching the same parents tries again.
 */
async function joinParentsToChat(entries: SyncEntry[]): Promise<void> {
  const parentIds = new Set<string>();
  const studentIds = new Set<string>();
  for (const { table, op, row } of entries) {
    if (op !== 'upsert') continue;
    if (table === 'parents') parentIds.add(String(row.id));
    if ((table === 'parent_students' || table === 'users') && row.parent_id) {
      parentIds.add(String(row.parent_id));
    }
    if (table === 'enrollments') studentIds.add(String(row.student_id));
  }
  try {
    if (studentIds.size > 0) {
      const families = await db
        .select({ parentId: parentStudents.parentId })
        .from(parentStudents)
        .where(inArray(parentStudents.studentId, [...studentIds]));
      for (const { parentId } of families) parentIds.add(parentId);
    }
    await chatProvisioning.onParentsSynced([...parentIds]);
  } catch (error) {
    console.error('✗ Joining synced parents to the chat failed:', error);
  }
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

  await assertRowFiles(server, entries);

  const byTable = (rows: SyncEntry[]) =>
    Object.keys(SYNCED_TABLES)
      .map((name) => [name, rows.filter((entry) => entry.table === name)] as const)
      .filter(([, ofTable]) => ofTable.length > 0);

  /** Change requests this batch settled, so whoever asked is told once. */
  const settled: DecidedRequest[] = [];
  /** Requests this batch closed, so their family is told once. */
  const closed: { id: string; status: 'issued' | 'rejected' }[] = [];

  const received = await db.transaction(async (tx) => {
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
      for (const entry of entries) {
        if (entry.table === 'change_requests') {
          const decided = await applyDecision(tx, server.subSchoolId, entry);
          if (decided) settled.push(decided);
          continue;
        }
        if (entry.table === 'document_requests') {
          const status =
            entry.op === 'upsert'
              ? await applyRequestDecision(tx, server.subSchoolId, entry.row)
              : null;
          if (status) closed.push({ id: entry.row.id as string, status });
          continue;
        }
        await apply(tx, server.subSchoolId, entry);
      }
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
  await joinParentsToChat(entries);
  for (const request of settled) {
    await notify(async () => [request.requested_by], {
      subSchoolId: server.subSchoolId,
      type: 'change_request_decided',
      params: {
        studentName: request.subject?.studentName ?? '—',
        what: request.table_name,
        status: request.status,
        ...(request.decision_note && { note: request.decision_note }),
      },
    });
  }
  for (const { id, status } of closed) {
    await announceRequest(id, status === 'issued' ? 'document_ready' : 'document_refused');
  }
  return received;
}

/** The highest entry the cloud has applied from this server: for information. */
export async function syncCursor(serverId: string): Promise<{ acknowledgedSeq: number }> {
  const [server] = await db
    .select({ lastReceivedSeq: schoolServers.lastReceivedSeq })
    .from(schoolServers)
    .where(eq(schoolServers.id, serverId));
  return { acknowledgedSeq: server?.lastReceivedSeq ?? 0 };
}
