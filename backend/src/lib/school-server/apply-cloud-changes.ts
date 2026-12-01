import { eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import { attachments, reports, subSchools } from '@/db/schema';
import {
  CAMPUS_TABLES,
  GROUP_TABLES,
  REFERENCE_TABLES,
  VERSION_TABLES,
} from '@/lib/sync/reference-tables';
import { fileExists, mimeOfKey, syncFiles } from '@/lib/sync/files';
import { insertOnce, keyOf, rowsNamed, upsertRow, type SyncedRow, type Tx } from '@/lib/sync/rows';
import { receiveChangeRequest } from '@/modules/change-requests/change-requests.receive';
import { announce } from '@/modules/document-requests/document-requests.service';
import {
  directorsOf,
  notify,
  reportHandlersOf,
} from '@/modules/notifications/notifications.service';
import { receiveDocumentRequest } from '@/modules/document-requests/document-requests.sync';
import type { CloudChange } from '@/modules/school-servers/sync-journal';
import { downloadFromCloud } from './cloud-files';

export class CloudChangeRefused extends Error {}

/** Whose rows this server may take in: its campus, and the group it belongs to. */
type Owner = { subSchoolId: string; schoolId: string };

/** The evidence of a report made in the cloud: of this campus, and only that. */
function assertAttachmentOfCampus(row: SyncedRow, subSchoolId: string): void {
  const key = row.key;
  if (
    row.attachable_type !== 'report' ||
    typeof key !== 'string' ||
    !key.startsWith(`schools/${subSchoolId}/`)
  ) {
    throw new CloudChangeRefused(
      "The cloud sent an attachment that is not a report's of this campus",
    );
  }
}

/** Refuses a row of another campus or another group: the cloud only sends this campus's. */
function assertOwned(table: string, row: SyncedRow, owner: Owner): void {
  const foreign = (what: string) =>
    new CloudChangeRefused(`The cloud sent ${table} of another ${what} than this server's`);
  if (Object.hasOwn(GROUP_TABLES, table)) {
    if (row.school_id !== owner.schoolId) throw foreign('school');
    if (row.sub_school_id != null && row.sub_school_id !== owner.subSchoolId)
      throw foreign('campus');
  } else if (Object.hasOwn(CAMPUS_TABLES, table)) {
    if (row.sub_school_id !== owner.subSchoolId) throw foreign('campus');
  } else if (table === 'sub_schools' && row.id !== owner.subSchoolId) {
    throw new CloudChangeRefused('The cloud sent another campus than this server belongs to');
  }
}

async function apply(tx: Tx, change: CloudChange): Promise<void> {
  const table = REFERENCE_TABLES[change.table];
  if (change.op === 'delete') {
    // Versions are never removed, and places are only changed: a removal of
    // either is not something this server follows.
    if (Object.hasOwn(VERSION_TABLES, change.table)) return;
    await tx.execute(
      sql`DELETE FROM ${sql.identifier(change.table)} t WHERE ${rowsNamed(keyOf(table), [change.row])}`,
    );
    return;
  }
  await upsertRow(tx, table, change.row);
}

/**
 * Applies a batch of what the cloud has for this school (ADR-012 point 2), all
 * of it or nothing. Only reference data and change requests are accepted: the
 * campus's own data is written here and nowhere else (ADR-010 D2). Applying a
 * batch twice, its confirmation lost, changes nothing. Entries come in the order
 * the cloud wrote them, so a row's parents (a folder, a template) arrive first.
 */
export async function applyCloudChanges(
  subSchoolId: string,
  changes: CloudChange[],
  options: { fetchImpl?: typeof fetch } = {},
): Promise<void> {
  const [campus] = await db
    .select({ schoolId: subSchools.schoolId })
    .from(subSchools)
    .where(eq(subSchools.id, subSchoolId));
  const owner: Owner = { subSchoolId, schoolId: campus?.schoolId ?? '' };

  // The files of the evidence a family attached to a report come first: a row never
  // names a file this server does not have (ADR-012 point 1).
  for (const { table, op, row } of changes) {
    if (table !== 'attachments' || op !== 'upsert') continue;
    assertAttachmentOfCampus(row, subSchoolId);
    const key = row.key as string;
    if (await fileExists(syncFiles(), key)) continue;
    await syncFiles().put(key, await downloadFromCloud(key, options.fetchImpl), mimeOfKey(key));
  }

  /** Requests new at this school, whose staff are told once the batch stands. */
  const arrived: string[] = [];
  /** Change requests waiting for the director, who is told once the batch stands. */
  const waiting: SyncedRow[] = [];
  /** Reports new at this school, whose handlers are told once the batch stands. */
  const reportsArrived: SyncedRow[] = [];

  await db.transaction(async (tx) => {
    for (const change of changes) {
      const { table, row } = change;
      if (table === 'reports' || table === 'attachments') {
        // A report made in the cloud, and its evidence: added once, never rewritten
        // by the cloud, and not sent back up as if the school had made them.
        if (table === 'reports' && row.sub_school_id !== subSchoolId) {
          throw new CloudChangeRefused('The cloud sent a report of another campus');
        }
        if (table === 'attachments') assertAttachmentOfCampus(row, subSchoolId);
        await tx.execute(sql`SELECT set_config('ecolinga.applying_sync', 'on', true)`);
        const added = await insertOnce(tx, table === 'reports' ? reports : attachments, row);
        if (added && table === 'reports') reportsArrived.push(row);
        await tx.execute(sql`SELECT set_config('ecolinga.applying_sync', 'off', true)`);
        continue;
      }
      if (table === 'document_requests') {
        if (row.sub_school_id !== subSchoolId) {
          throw new CloudChangeRefused('The cloud sent a document request of another campus');
        }
        // Not a change of the school's own: it must not go back up.
        await tx.execute(sql`SELECT set_config('ecolinga.applying_sync', 'on', true)`);
        if (await receiveDocumentRequest(tx, row)) arrived.push(row.id as string);
        await tx.execute(sql`SELECT set_config('ecolinga.applying_sync', 'off', true)`);
        continue;
      }
      if (table === 'change_requests') {
        if (row.sub_school_id !== subSchoolId) {
          throw new CloudChangeRefused('The cloud sent a change request of another campus');
        }
        if ((await receiveChangeRequest(tx, row)) === 'waiting') waiting.push(row);
        continue;
      }
      if (!Object.hasOwn(REFERENCE_TABLES, table)) {
        throw new CloudChangeRefused(`The cloud sent a table it may not write: ${table}`);
      }
      assertOwned(table, row, owner);
      await apply(tx, change);
    }
  });

  for (const id of arrived) await announce(id, 'document_requested');
  for (const row of reportsArrived) {
    // Only what kind of report: who made it, and what it says, is read in the report.
    await notify(() => reportHandlersOf(subSchoolId), {
      subSchoolId,
      type: 'report_received',
      params: { category: String(row.category) },
    });
  }
  for (const row of waiting) {
    const subject = row.subject as { studentName?: string } | null;
    await notify(() => directorsOf(subSchoolId), {
      subSchoolId,
      type: 'change_request_waiting',
      params: {
        studentName: subject?.studentName ?? '—',
        what: String(row.table_name),
        requester: String(row.requested_by_name),
      },
    });
  }
}
