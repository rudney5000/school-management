import { sql } from 'drizzle-orm';
import type { SyncedRow, Tx } from '@/lib/sync/rows';

/** The request as a row of the table, from the JSON a database wrote. */
const populate = (row: SyncedRow) =>
  sql`jsonb_populate_record(NULL::document_requests, ${JSON.stringify(row)}::jsonb)`;

/**
 * Takes in, on the school's server, a request the cloud sends (ADR-012). A new
 * one is added; one already here is left as the school has it, except a
 * cancellation by the family of one nobody has begun to answer. The school's
 * own state wins: a request it answered stays answered. Returns whether the
 * request is new, so the school's staff are told of it.
 *
 * Meant to run with `ecolinga.applying_sync` on, so the row is not sent back up.
 */
export async function receiveDocumentRequest(tx: Tx, row: SyncedRow): Promise<boolean> {
  const inserted = await tx.execute<{ id: string }>(sql`
    INSERT INTO document_requests
    SELECT * FROM ${populate(row)}
    ON CONFLICT DO NOTHING
    RETURNING id`);
  if (inserted.length > 0) return true;

  if (row.status === 'cancelled') {
    await tx.execute(sql`
      UPDATE document_requests t
      SET status = 'cancelled', handled_by = s.handled_by, handled_at = s.handled_at
      FROM ${populate(row)} s
      WHERE t.id = s.id AND t.status = 'pending' AND t.claimed_at IS NULL`);
  }
  return false;
}

/**
 * Takes in, in the cloud, what the school decided about a request (ADR-012): the
 * document issued for it, or its refusal. The school made the decision, so it
 * wins over a family's cancellation made meanwhile. Nothing else of the row is
 * taken: a server cannot create a request, nor change who asked for what.
 * Returns the new status when this decision is the one that closed it, so the
 * family is told once, however many times the batch is sent.
 */
export async function applyRequestDecision(
  tx: Tx,
  subSchoolId: string,
  row: SyncedRow,
): Promise<'issued' | 'rejected' | null> {
  if (row.status !== 'issued' && row.status !== 'rejected') return null;

  const updated = await tx.execute<{ status: 'issued' | 'rejected' }>(sql`
    UPDATE document_requests t
    SET status = s.status, handled_by = s.handled_by, handled_at = s.handled_at,
        rejection_reason = s.rejection_reason, issued_document_id = s.issued_document_id,
        claimed_at = NULL
    FROM ${populate(row)} s
    WHERE t.id = s.id AND t.sub_school_id = ${subSchoolId}
      AND t.status IN ('pending', 'cancelled')
    RETURNING t.status`);
  return updated[0]?.status ?? null;
}
