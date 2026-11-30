import { sql } from 'drizzle-orm';
import { db } from '@/db';
import type { Tx } from './rows';

/**
 * Runs a removal in the name of an account, for the history (ADR-014): a removed
 * row cannot say who removed it, while a written one carries its author.
 */
export function asActor<T>(actorId: string | undefined, work: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('ecolinga.actor', ${actorId ?? ''}, true)`);
    return work(tx);
  });
}
