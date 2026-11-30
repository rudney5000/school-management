import { and, eq, isNull } from 'drizzle-orm';
import { db } from '@/db';
import { schoolServers } from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';
import { isSchoolDatabase } from './school-database';

/**
 * Nobody changes a school's grades or attendances from the cloud without its
 * permission (ADR-010 D3): where a campus has its own server, the school is the
 * one that writes, and a change asked from outside is a request that the
 * director allows (ADR-012 point 6). Called before any such write; at the school
 * itself, and for a campus without a server, it lets everything through.
 */
export async function assertDirectEditAllowed(subSchoolId: string): Promise<void> {
  if (await isSchoolDatabase()) return;
  const [server] = await db
    .select({ id: schoolServers.id })
    .from(schoolServers)
    .where(and(eq(schoolServers.subSchoolId, subSchoolId), isNull(schoolServers.revokedAt)));
  if (!server) return;

  throw new AppError(
    'USE_CHANGE_REQUEST',
    "Ce campus a son propre serveur : la modification se fait à l'école, ou par une demande dans « Modifications demandées ».",
    409,
  );
}
