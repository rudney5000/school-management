import { and, eq, isNull } from 'drizzle-orm';
import { db } from '@/db';
import { schoolServers } from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';
import { isSchoolDatabase } from './school-database';

/**
 * Whether the cloud must leave this campus's data to its school: it has an
 * active server, and this is not that server's own database.
 */
async function ownedBySchoolServer(subSchoolId: string): Promise<boolean> {
  if (await isSchoolDatabase()) return false;
  const [server] = await db
    .select({ id: schoolServers.id })
    .from(schoolServers)
    .where(and(eq(schoolServers.subSchoolId, subSchoolId), isNull(schoolServers.revokedAt)));
  return Boolean(server);
}

/**
 * Nobody changes a school's grades or attendances from the cloud without its
 * permission (ADR-010 D3): where a campus has its own server, the school is the
 * one that writes, and a change asked from outside is a request that the
 * director allows (ADR-012 point 6). Called before any such write; at the school
 * itself, and for a campus without a server, it lets everything through.
 */
export async function assertDirectEditAllowed(subSchoolId: string): Promise<void> {
  if (!(await ownedBySchoolServer(subSchoolId))) return;
  throw new AppError(
    'USE_CHANGE_REQUEST',
    "Ce campus a son propre serveur : la modification se fait à l'école, ou par une demande dans « Modifications demandées ».",
    409,
  );
}

/**
 * Documents are issued, revoked and signed where the campus's server is
 * (ADR-011): the numbers of its documents have one writer, the school, so two
 * documents never get the same number. The cloud receives them (ADR-012).
 */
export async function assertDocumentsWrittenHere(subSchoolId: string): Promise<void> {
  if (!(await ownedBySchoolServer(subSchoolId))) return;
  throw new AppError(
    'AT_SCHOOL',
    "Ce campus a son propre serveur : les documents s'émettent, se révoquent et se signent à l'école. Le cloud les reçoit ensuite.",
    409,
  );
}

/**
 * Accounts of a campus with its own server are written at the school
 * (ADR-010 D4): a password changed in the cloud would be overwritten by the
 * school's next send. Called with every campus an account belongs to.
 */
export async function assertAccountsWrittenHere(subSchoolIds: string[]): Promise<void> {
  for (const id of subSchoolIds) {
    if (!(await ownedBySchoolServer(id))) continue;
    throw new AppError(
      'AT_SCHOOL',
      "Ce campus a son propre serveur : les comptes et leurs mots de passe se gèrent à l'école.",
      409,
    );
  }
}
