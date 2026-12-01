import { and, asc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { academicPeriodEvents, academicPeriods, users, workers } from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';
import { MIN_REASON_LENGTH } from './period-correction';

export type PeriodActor = { id: string; label: string };

/** The name a worker goes by, else what the account is known as. */
async function nameOf(actor: PeriodActor): Promise<string> {
  const [worker] = await db
    .select({ firstName: workers.firstName, lastName: workers.lastName })
    .from(users)
    .innerJoin(workers, eq(users.workerId, workers.id))
    .where(eq(users.id, actor.id));
  return worker ? `${worker.firstName} ${worker.lastName}` : actor.label;
}

/**
 * Closing a period of grades, and reopening it (ADR-010 D5). Closed, the
 * period's grades are the base of the official report cards: only a director or
 * an administrator corrects them, with a written reason (period-correction.ts).
 * Both acts are kept, with who and why, and go up to the cloud. Never automatic.
 */
export class PeriodClosingService {
  private async find(id: string, subSchoolId: string) {
    const [period] = await db
      .select()
      .from(academicPeriods)
      .where(and(eq(academicPeriods.id, id), eq(academicPeriods.subSchoolId, subSchoolId)));
    if (!period) throw new AppError('NOT_FOUND', 'Période académique introuvable', 404);
    return period;
  }

  async close(id: string, subSchoolId: string, actor: PeriodActor, reason?: string) {
    const period = await this.find(id, subSchoolId);
    if (period.closedAt) throw new AppError('CONFLICT', 'Cette période est déjà clôturée', 409);
    const actorName = await nameOf(actor);

    return db.transaction(async (tx) => {
      const [closed] = await tx
        .update(academicPeriods)
        .set({ closedAt: new Date(), closedBy: actor.id, updatedAt: new Date() })
        .where(eq(academicPeriods.id, id))
        .returning();
      await tx.insert(academicPeriodEvents).values({
        subSchoolId,
        academicPeriodId: id,
        periodName: period.name,
        action: 'close',
        reason: reason?.trim() || null,
        actorId: actor.id,
        actorName,
      });
      return closed;
    });
  }

  async reopen(id: string, subSchoolId: string, actor: PeriodActor, reason: string) {
    const period = await this.find(id, subSchoolId);
    if (!period.closedAt) throw new AppError('CONFLICT', "Cette période n'est pas clôturée", 409);
    if (reason.trim().length < MIN_REASON_LENGTH) {
      throw new AppError('REASON_REQUIRED', 'Un motif écrit est obligatoire pour rouvrir', 400);
    }
    const actorName = await nameOf(actor);

    return db.transaction(async (tx) => {
      const [reopened] = await tx
        .update(academicPeriods)
        .set({ closedAt: null, closedBy: null, updatedAt: new Date() })
        .where(eq(academicPeriods.id, id))
        .returning();
      await tx.insert(academicPeriodEvents).values({
        subSchoolId,
        academicPeriodId: id,
        periodName: period.name,
        action: 'reopen',
        reason: reason.trim(),
        actorId: actor.id,
        actorName,
      });
      return reopened;
    });
  }

  /** Every closing and reopening of the campus's periods, oldest first. */
  async events(subSchoolId: string) {
    return db
      .select()
      .from(academicPeriodEvents)
      .where(eq(academicPeriodEvents.subSchoolId, subSchoolId))
      .orderBy(asc(academicPeriodEvents.createdAt));
  }
}
