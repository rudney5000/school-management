import { and, desc, eq, isNull } from 'drizzle-orm';
import type { z } from 'zod';
import { db } from '@/db';
import { changeRequests, schoolServers, users, workers } from '@/db/schema';
import type { RequestedChanges } from '@/db/schema';
import { isSchoolDatabase } from '@/lib/sync/school-database';
import { AppError } from '@/shared/errors/app-error';
import type { CreateChangeRequestInput, DecideChangeRequestInput } from './change-requests.schema';
import {
  findTarget,
  isSupported,
  isTargetName,
  TARGETS,
  writeRequested,
  type TargetName,
  type TargetRow,
} from './change-requests.targets';
import { findSubjects, type ChangeTarget } from './change-requests.subjects';

export type ChangeRequestRecord = typeof changeRequests.$inferSelect;

export type ChangeRequestView = ChangeRequestRecord & {
  /** The row as it stands in this database; null once removed. */
  current: { version: number; values: Record<string, unknown> } | null;
};

export type ChangeRequestContext = {
  /** Requests are made in the cloud and decided on the school's server. */
  side: 'cloud' | 'school';
  /** In the cloud: whether the campus has a server, so that changes are asked. */
  serverActive: boolean;
  /** Whether requests concern this campus at all, now or in the past. */
  relevant: boolean;
};

/** Who is asking or deciding: `label` names an account without a worker record. */
export type Actor = { id: string; label: string; role: string };

const conflict = (message: string) => new AppError('CONFLICT', message, 409);

async function nameOf(actor: Actor): Promise<string> {
  const [worker] = await db
    .select({ firstName: workers.firstName, lastName: workers.lastName })
    .from(users)
    .innerJoin(workers, eq(users.workerId, workers.id))
    .where(eq(users.id, actor.id));
  return worker ? `${worker.firstName} ${worker.lastName}` : actor.label;
}

async function hasActiveServer(subSchoolId: string): Promise<boolean> {
  const [server] = await db
    .select({ id: schoolServers.id })
    .from(schoolServers)
    .where(and(eq(schoolServers.subSchoolId, subSchoolId), isNull(schoolServers.revokedAt)));
  return Boolean(server);
}

/** The requested values, checked against the table's rules and the row's own. */
function requestedChanges(
  name: TargetName,
  asked: Record<string, unknown>,
  row: TargetRow,
): RequestedChanges {
  const rules: Record<string, z.ZodTypeAny> = TARGETS[name];
  const changes: RequestedChanges = {};
  for (const [field, value] of Object.entries(asked)) {
    const parsed = Object.hasOwn(rules, field) ? rules[field].safeParse(value) : null;
    if (!parsed?.success) {
      throw new AppError('VALIDATION_ERROR', `Valeur refusée pour « ${field} »`, 400);
    }
    if (parsed.data !== row[field]) changes[field] = { from: row[field], to: parsed.data };
  }
  if (Object.keys(changes).length === 0) {
    throw new AppError('VALIDATION_ERROR', 'La demande ne change rien', 400);
  }
  return changes;
}

/**
 * Changes asked from outside a school that has its own server (ADR-010 D3): the
 * cloud records them, the school applies them or has its director decide.
 */
export class ChangeRequestsService {
  async context(subSchoolId: string): Promise<ChangeRequestContext> {
    const school = await isSchoolDatabase();
    const serverActive = !school && (await hasActiveServer(subSchoolId));
    const [past] = await db
      .select({ id: changeRequests.id })
      .from(changeRequests)
      .where(eq(changeRequests.subSchoolId, subSchoolId))
      .limit(1);
    return {
      side: school ? 'school' : 'cloud',
      serverActive,
      relevant: school || serverActive || Boolean(past),
    };
  }

  /** A student's grades or attendances, to pick the one to correct. */
  async targets(
    subSchoolId: string,
    tableName: TargetName,
    studentId: string,
  ): Promise<ChangeTarget[]> {
    return db.transaction((tx) => findSubjects(tx, tableName, subSchoolId, { studentId }));
  }

  async create(
    subSchoolId: string,
    input: CreateChangeRequestInput,
    actor: Actor,
  ): Promise<ChangeRequestRecord> {
    if (await isSchoolDatabase()) {
      throw conflict("Sur le serveur de l'école, la donnée se modifie directement");
    }
    if (!(await hasActiveServer(subSchoolId))) {
      throw conflict("Ce campus n'a pas de serveur d'école : la donnée se modifie directement");
    }
    const requestedByName = await nameOf(actor);

    return db.transaction(async (tx) => {
      const row = await findTarget(tx, input.tableName, input.rowId);
      const [target] = await findSubjects(tx, input.tableName, subSchoolId, { rowId: input.rowId });
      if (row?.subSchoolId !== subSchoolId || !target) {
        throw new AppError('NOT_FOUND', 'Donnée introuvable', 404);
      }
      const [request] = await tx
        .insert(changeRequests)
        .values({
          subSchoolId,
          tableName: input.tableName,
          rowId: input.rowId,
          subject: target.subject,
          changes: requestedChanges(input.tableName, input.changes, row),
          baseVersion: row.version,
          reason: input.reason,
          requestedBy: actor.id,
          requestedByName,
          requestedByRole: actor.role,
        })
        .returning();
      return request;
    });
  }

  /** The campus's requests, newest first, each beside the row as it is now. */
  async list(
    subSchoolId: string,
    status?: ChangeRequestRecord['status'],
  ): Promise<ChangeRequestView[]> {
    return db.transaction(async (tx) => {
      const requests = await tx
        .select()
        .from(changeRequests)
        .where(
          and(
            eq(changeRequests.subSchoolId, subSchoolId),
            status ? eq(changeRequests.status, status) : undefined,
          ),
        )
        .orderBy(desc(changeRequests.createdAt));

      const views: ChangeRequestView[] = [];
      for (const request of requests) {
        const row = isTargetName(request.tableName)
          ? await findTarget(tx, request.tableName, request.rowId)
          : null;
        views.push({
          ...request,
          current: row && {
            version: row.version,
            values: Object.fromEntries(
              Object.keys(request.changes).map((field) => [field, row[field]]),
            ),
          },
        });
      }
      return views;
    });
  }

  /**
   * The director's choice on a conflict, made on the school's server: apply the
   * requested values over the current ones, or keep the school's.
   */
  async decide(
    id: string,
    subSchoolId: string,
    input: DecideChangeRequestInput,
    actor: Actor,
  ): Promise<ChangeRequestRecord> {
    if (!(await isSchoolDatabase())) {
      throw conflict("Une demande se tranche sur le serveur de l'école");
    }
    const decidedByName = await nameOf(actor);

    return db.transaction(async (tx) => {
      const [request] = await tx
        .select()
        .from(changeRequests)
        .where(and(eq(changeRequests.id, id), eq(changeRequests.subSchoolId, subSchoolId)))
        .for('update');
      if (!request) throw new AppError('NOT_FOUND', 'Demande introuvable', 404);
      if (request.status !== 'conflict' && request.status !== 'pending') {
        throw conflict("Cette demande n'attend pas de décision");
      }

      if (input.decision === 'apply') {
        const { tableName, rowId, changes } = request;
        if (!isTargetName(tableName) || !isSupported(tableName, changes)) {
          throw conflict('Ce serveur ne sait pas appliquer cette demande : mettez-le à jour');
        }
        const row = await findTarget(tx, tableName, rowId, true);
        if (row?.subSchoolId !== subSchoolId) {
          throw conflict("La donnée n'existe plus : la demande ne peut qu'être refusée");
        }
        if (row.version !== input.currentVersion) {
          throw conflict('La donnée a encore changé : relisez-la avant de décider');
        }
        await writeRequested(tx, tableName, request, decidedByName);
      }

      const [decided] = await tx
        .update(changeRequests)
        .set({
          status: input.decision === 'apply' ? 'applied' : 'rejected',
          decidedBy: actor.id,
          decidedByName,
          decidedAt: new Date(),
          decisionNote: input.note ?? null,
        })
        .where(eq(changeRequests.id, id))
        .returning();
      return decided;
    });
  }
}
