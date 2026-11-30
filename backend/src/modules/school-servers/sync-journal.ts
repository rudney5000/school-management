import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db } from '@/db';
import { syncJournal } from '@/db/schema';
import type { SyncedRow, Tx } from '@/lib/sync/rows';

export type CloudChange = {
  seq: number;
  table: string;
  /** `delete` carries the removed row's last state; older clouds send none: an upsert. */
  op: 'upsert' | 'delete';
  row: SyncedRow;
};

export const CHANGES_BATCH = 500;

/** What this server has not confirmed yet, oldest first (ADR-012 point 2). */
export async function pendingChanges(serverId: string): Promise<{ changes: CloudChange[] }> {
  const changes = await db
    .select({
      seq: syncJournal.seq,
      table: syncJournal.tableName,
      op: sql<CloudChange['op']>`${syncJournal.op}`,
      row: syncJournal.row,
    })
    .from(syncJournal)
    .where(and(eq(syncJournal.serverId, serverId), isNull(syncJournal.deliveredAt)))
    .orderBy(asc(syncJournal.seq))
    .limit(CHANGES_BATCH);
  return { changes };
}

/**
 * Marks exactly these entries as applied by the server, never "everything up to
 * a number": one numbered lower may be saved later, and would be lost.
 */
export async function confirmChanges(serverId: string, seqs: number[]): Promise<void> {
  await db
    .update(syncJournal)
    .set({ deliveredAt: new Date() })
    .where(
      and(
        eq(syncJournal.serverId, serverId),
        inArray(syncJournal.seq, seqs),
        isNull(syncJournal.deliveredAt),
      ),
    );
}

/**
 * Queues the campus's undecided requests for a server that replaces another
 * (ADR-013 D4): the former one received them, this one has not.
 */
export async function queueOpenRequests(
  tx: Tx,
  serverId: string,
  subSchoolId: string,
): Promise<void> {
  await tx.execute(sql`
    INSERT INTO sync_journal (server_id, table_name, op, row)
    SELECT ${serverId}, 'change_requests', 'upsert', to_jsonb(r)
    FROM change_requests r
    WHERE r.sub_school_id = ${subSchoolId} AND r.status IN ('pending', 'conflict')
    ORDER BY r.created_at`);
}
