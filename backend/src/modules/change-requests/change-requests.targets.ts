import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { academicPeriods, grades, studentAttendances, users } from '@/db/schema';
import type { RequestedChanges } from '@/db/schema';
import type { Tx } from '@/lib/sync/rows';

/** A number as `numeric(x, 2)` columns give it back, so values compare as is. */
const decimal = (min: number, max: number) =>
  z
    .number()
    .min(min)
    .max(max)
    .transform((value) => value.toFixed(2));
const text = (max: number) => z.string().max(max).nullable();

/**
 * What may be asked from outside the school, field by field. Only the tables
 * that count their versions can be: that is how a conflict is told (ADR-012).
 */
export const TARGETS = {
  grades: {
    score: decimal(0, 999.99).nullable(),
    maxScore: decimal(0.01, 999.99),
    coefficient: decimal(0.01, 99.99),
    comment: text(500),
  },
  student_attendances: {
    status: z.enum(['PRESENT', 'ABSENT', 'LATE', 'EXCUSED']),
    reason: text(1000),
    note: text(255),
  },
} satisfies Record<string, Record<string, z.ZodTypeAny>>;

export type TargetName = keyof typeof TARGETS;

export const isTargetName = (name: string): name is TargetName => Object.hasOwn(TARGETS, name);

const TABLES = { grades, student_attendances: studentAttendances };

export type TargetRow = { subSchoolId: string; version: number } & Record<string, unknown>;

/** The row a request is about; `lock` holds it until the transaction ends. */
export async function findTarget(
  tx: Tx,
  name: TargetName,
  rowId: string,
  lock = false,
): Promise<TargetRow | null> {
  const table = TABLES[name];
  const query = tx.select().from(table).where(eq(table.id, rowId));
  const [row] = await (lock ? query.for('update') : query);
  return (row as TargetRow | undefined) ?? null;
}

/**
 * Whether the record belongs to a closed period of grades (ADR-010 D5): a change
 * asked from outside never goes through by itself there, even a director's, and
 * is applied only with the reason it was asked with.
 */
export async function inClosedPeriod(tx: Tx, name: TargetName, row: TargetRow): Promise<boolean> {
  if (name !== 'grades') return false;
  const [period] = await tx
    .select({ closedAt: academicPeriods.closedAt })
    .from(academicPeriods)
    .where(eq(academicPeriods.id, row.academicPeriodId as string));
  return Boolean(period?.closedAt);
}

/** Whether every field asked is one this server knows how to write. */
export const isSupported = (name: string, changes: RequestedChanges): boolean =>
  isTargetName(name) && Object.keys(changes).every((field) => Object.hasOwn(TARGETS[name], field));

/**
 * Writes the requested values. The author recorded on the row is whoever asked
 * for them, or nobody when that account stayed in the cloud (a super-admin):
 * the request keeps their name either way. The history is told the request, and
 * who allowed it when a director had to (ADR-014).
 */
export async function writeRequested(
  tx: Tx,
  name: TargetName,
  request: {
    id: string;
    rowId: string;
    changes: RequestedChanges;
    requestedBy: string;
    reason: string;
  },
  approvedByName = '',
): Promise<void> {
  const values = Object.fromEntries(
    Object.entries(request.changes).map(([field, change]) => [field, change.to]),
  );
  const [author] = await tx
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, request.requestedBy));

  // The reason it was asked with travels with the change, into the history: it is
  // also what lets a correction of a closed period through.
  const tell = (id: string, approver: string, reason: string) =>
    tx.execute(sql`SELECT set_config('ecolinga.change_request', ${id}, true),
                          set_config('ecolinga.approver', ${approver}, true),
                          set_config('ecolinga.correction_reason', ${reason}, true)`);

  await tell(request.id, approvedByName, request.reason);
  if (name === 'grades') {
    await tx
      .update(grades)
      .set({ ...values, gradedBy: author?.id ?? null, updatedAt: new Date() })
      .where(eq(grades.id, request.rowId));
  } else {
    await tx
      .update(studentAttendances)
      .set({ ...values, recordedBy: author?.id ?? null })
      .where(eq(studentAttendances.id, request.rowId));
  }
  // Several requests may be applied in one transaction.
  await tell('', '', '');
}
