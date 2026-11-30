import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { syncSettings } from '@/db/schema';

/**
 * Whether this database is a school server's: its campus is imported and its
 * changes are recorded for the cloud (ADR-012).
 */
export async function isSchoolDatabase(): Promise<boolean> {
  const [setting] = await db
    .select({ key: syncSettings.key })
    .from(syncSettings)
    .where(and(eq(syncSettings.key, 'outbox'), eq(syncSettings.value, 'on')));
  return Boolean(setting);
}
