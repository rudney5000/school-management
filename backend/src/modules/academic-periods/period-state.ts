import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { academicPeriods } from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';

/** Whether a period of grades is closed. A period that does not exist is not. */
export async function isPeriodClosed(academicPeriodId: string): Promise<boolean> {
  const [period] = await db
    .select({ closedAt: academicPeriods.closedAt })
    .from(academicPeriods)
    .where(eq(academicPeriods.id, academicPeriodId));
  return Boolean(period?.closedAt);
}

/**
 * An official report card only exists for a closed period (ADR-010 D5): until
 * then its grades can still change.
 */
export async function assertPeriodClosed(academicPeriodId: string): Promise<void> {
  if (!(await isPeriodClosed(academicPeriodId))) {
    throw new AppError(
      'PERIOD_OPEN',
      'The period is not closed: the official report card only exists once it is',
      409,
    );
  }
}
