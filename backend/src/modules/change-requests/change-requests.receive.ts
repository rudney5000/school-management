import { eq, sql } from 'drizzle-orm';
import { changeRequests } from '@/db/schema';
import type { SyncedRow, Tx } from '@/lib/sync/rows';
import {
  findTarget,
  inClosedPeriod,
  isSupported,
  isTargetName,
  writeRequested,
} from './change-requests.targets';

/**
 * Takes in a request on the school's server (ADR-012 point 6). A director's,
 * untouched since it was asked (same version), changes the row at once, and the
 * director answers for it; any other request, or one on a row changed meanwhile,
 * waits for the director, and nothing is overwritten. One already received is
 * left as the school has it: a batch sent again decides nothing twice. Says what
 * became of a new one, so the director is told when it waits for them.
 */
export async function receiveChangeRequest(
  tx: Tx,
  row: SyncedRow,
): Promise<'waiting' | 'applied' | null> {
  const inserted = await tx.execute<{ id: string }>(sql`
    INSERT INTO change_requests
    SELECT * FROM jsonb_populate_record(NULL::change_requests, ${JSON.stringify(row)}::jsonb)
    ON CONFLICT (id) DO NOTHING
    RETURNING id`);
  if (inserted.length === 0) return null;

  const [request] = await tx
    .select()
    .from(changeRequests)
    .where(eq(changeRequests.id, inserted[0].id));
  // Already in conflict: received by the server this one replaces.
  if (request.status !== 'pending') return null;

  const { tableName, rowId, changes } = request;
  if (isTargetName(tableName) && isSupported(tableName, changes)) {
    const target = await findTarget(tx, tableName, rowId, true);
    if (target?.subSchoolId === request.subSchoolId && target.version === request.baseVersion) {
      // A closed period's grades are never changed by themselves (ADR-010 D5).
      if (await inClosedPeriod(tx, tableName, target)) return 'waiting';
      // Untouched since it was asked. Only a director's change goes through by
      // itself, under their responsibility (ADR-014): anyone else's waits for the
      // director's permission, as it is.
      if (request.requestedByRole !== 'director') return 'waiting';
      await writeRequested(tx, tableName, request);
      await tx
        .update(changeRequests)
        .set({ status: 'applied', decidedAt: new Date() })
        .where(eq(changeRequests.id, request.id));
      return 'applied';
    }
  }
  await tx
    .update(changeRequests)
    .set({ status: 'conflict' })
    .where(eq(changeRequests.id, request.id));
  return 'waiting';
}
