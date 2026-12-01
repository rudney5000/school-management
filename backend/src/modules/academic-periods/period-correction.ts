import { eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import { academicPeriods } from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Who is writing, and, for a closed period, why. */
export type CorrectionContext = { role: string; reason?: string };

/** Who may correct a grade once its period is closed (ADR-010 D5). */
export const CORRECTORS = ['director', 'admin', 'super_admin'];

export const MIN_REASON_LENGTH = 3;

/** The context of a request: the caller's role and the reason they gave, if any. */
export const correctionOf = (req: {
  user?: { role: string };
  query: Record<string, unknown>;
}): CorrectionContext | undefined => {
  if (!req.user) return undefined;
  const reason = req.query.correctionReason;
  return { role: req.user.role, reason: typeof reason === 'string' ? reason : undefined };
};

/**
 * Runs a write on the grades of a period, in a transaction. Open, it is as it
 * always was. Closed, only a director or an administrator may correct it, with
 * a written reason, which the database keeps in the history (ADR-010 D5): the
 * guard of migration 0040 refuses the write without it. `actorId` names who
 * removes a row, which a removed row cannot say itself (ADR-014).
 */
export async function withPeriodRules<T>(
  periodId: string | null,
  correction: CorrectionContext | undefined,
  work: (tx: Tx) => Promise<T>,
  options: { actorId?: string } = {},
): Promise<T> {
  let reason = '';
  if (periodId) {
    const [period] = await db
      .select({ closedAt: academicPeriods.closedAt })
      .from(academicPeriods)
      .where(eq(academicPeriods.id, periodId));
    if (period?.closedAt) {
      if (!correction || !CORRECTORS.includes(correction.role)) {
        throw new AppError(
          'PERIOD_CLOSED',
          'Cette période de notes est clôturée : demandez la correction au directeur.',
          403,
        );
      }
      reason = correction.reason?.trim() ?? '';
      if (reason.length < MIN_REASON_LENGTH) {
        throw new AppError(
          'REASON_REQUIRED',
          'Cette période de notes est clôturée : un motif écrit est obligatoire pour corriger.',
          400,
        );
      }
    }
  }

  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('ecolinga.actor', ${options.actorId ?? ''}, true),
                                set_config('ecolinga.correction_reason', ${reason}, true)`);
    return work(tx);
  });
}
