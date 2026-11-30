import { db } from '@/db';
import { REFERENCE_TABLES } from '@/lib/sync/reference-tables';
import { upsertRow } from '@/lib/sync/rows';
import { receiveChangeRequest } from '@/modules/change-requests/change-requests.receive';
import type { CloudChange } from '@/modules/school-servers/sync-journal';

export class CloudChangeRefused extends Error {}

/**
 * Applies a batch of what the cloud has for this school (ADR-012 point 2), all
 * of it or nothing. Only reference data and change requests are accepted: the
 * campus's own data is written here and nowhere else (ADR-010 D2). Applying a
 * batch twice, its confirmation lost, changes nothing.
 */
export async function applyCloudChanges(
  subSchoolId: string,
  changes: CloudChange[],
): Promise<void> {
  await db.transaction(async (tx) => {
    for (const { table, row } of changes) {
      if (table === 'change_requests') {
        if (row.sub_school_id !== subSchoolId) {
          throw new CloudChangeRefused('The cloud sent a change request of another campus');
        }
        await receiveChangeRequest(tx, row);
        continue;
      }
      if (!Object.hasOwn(REFERENCE_TABLES, table)) {
        throw new CloudChangeRefused(`The cloud sent a table it may not write: ${table}`);
      }
      if (table === 'sub_schools' && row.id !== subSchoolId) {
        throw new CloudChangeRefused('The cloud sent another campus than this server belongs to');
      }
      await upsertRow(tx, REFERENCE_TABLES[table], row);
    }
  });
}
