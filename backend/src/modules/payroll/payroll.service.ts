import { and, eq, gte, isNull, lte, or } from 'drizzle-orm';
import { db } from '@/db';
import { expenses, payrolls, teachers, teacherSchools, workers } from '@/db/schema';
import {
  assertCurrencyOffered,
  chooseCurrency,
  currencyListOf,
  defaultCurrencyOf,
} from '@/modules/currencies/school-currency';
import { AppError } from '@/shared/errors/app-error';
import type { UpdatePayrollDto, PayPayrollDto } from './payroll.schema';

const cents = (value: unknown): number => Math.round(Number(value ?? 0) * 100);
const money = (value: unknown): number => cents(value) / 100;
const fixed = (inCents: number): string => (inCents / 100).toFixed(2);

const today = (): string => new Date().toISOString().slice(0, 10);

/** The first and the last day of a month, `YYYY-MM-DD`. */
function bounds(month: string) {
  const [year, number] = month.split('-').map(Number) as [number, number];
  const last = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return { first: `${month}-01`, last: `${month}-${String(last).padStart(2, '0')}` };
}

type Row = {
  line: typeof payrolls.$inferSelect;
  teacherFirst: string | null;
  teacherLast: string | null;
  workerFirst: string | null;
  workerLast: string | null;
  jobTitle: string | null;
};

const view = ({ line, teacherFirst, teacherLast, workerFirst, workerLast, jobTitle }: Row) => ({
  id: line.id,
  month: line.month,
  kind: line.teacherId ? ('teacher' as const) : ('worker' as const),
  name: line.teacherId ? `${teacherFirst} ${teacherLast}` : `${workerFirst} ${workerLast}`,
  jobTitle: line.teacherId ? null : jobTitle,
  baseAmount: money(line.baseAmount),
  bonus: money(line.bonus),
  deduction: money(line.deduction),
  amount: money(line.amount),
  currencyId: line.currencyId,
  note: line.note,
  status: line.status,
  method: line.method,
  paidAt: line.paidAt?.toISOString() ?? null,
  cancelReason: line.cancelReason,
});

/** The pay of the staff of a school, month by month. */
export class PayrollService {
  private async rowOf(id: string, subSchoolId: string): Promise<Row> {
    const [row] = await this.rows(and(eq(payrolls.id, id), eq(payrolls.subSchoolId, subSchoolId)));
    if (!row) throw new AppError('NOT_FOUND', 'Ligne de paie introuvable', 404);
    return row;
  }

  private rows(where: ReturnType<typeof and>): Promise<Row[]> {
    return db
      .select({
        line: payrolls,
        teacherFirst: teachers.firstName,
        teacherLast: teachers.lastName,
        workerFirst: workers.firstName,
        workerLast: workers.lastName,
        jobTitle: workers.jobTitle,
      })
      .from(payrolls)
      .leftJoin(teachers, eq(teachers.id, payrolls.teacherId))
      .leftJoin(workers, eq(workers.id, payrolls.workerId))
      .where(where);
  }

  /**
   * The lines of a month in one currency (the school's own unless another is asked for), and what
   * they add up to (a cancelled line is not counted): pay of two currencies is never added.
   */
  async list(subSchoolId: string, month: string, currencyId?: string) {
    const all = await this.rows(
      and(eq(payrolls.subSchoolId, subSchoolId), eq(payrolls.month, month)),
    );
    const available = await currencyListOf(
      all.map((row) => row.line.currencyId),
      subSchoolId,
    );
    const currency = await chooseCurrency(currencyId, available, subSchoolId);
    const rows = all.filter((row) => (row.line.currencyId ?? null) === currency.id);
    const lines = rows
      .map(view)
      .sort((a, b) => a.name.localeCompare(b.name) || a.kind.localeCompare(b.kind));

    let net = 0;
    let paid = 0;
    let pending = 0;
    for (const line of lines) {
      if (line.status === 'CANCELLED') continue;
      net += cents(line.amount);
      if (line.status === 'PAID') paid += cents(line.amount);
      else pending += cents(line.amount);
    }
    return {
      month,
      currency: currency.symbol,
      currencyId: currency.id,
      currencies: available,
      lines,
      totals: { net: net / 100, paid: paid / 100, pending: pending / 100 },
    };
  }

  /**
   * Writes a line for each teacher at work that month and each worker of the school, at their
   * salary. Whoever already has a line is left alone, so it can be done again when someone joins.
   */
  async generate(subSchoolId: string, month: string) {
    const { first, last } = bounds(month);

    const teachersAtWork = await db
      .select({ teacherId: teacherSchools.teacherId, salary: teacherSchools.salary })
      .from(teacherSchools)
      .where(
        and(
          eq(teacherSchools.subSchoolId, subSchoolId),
          eq(teacherSchools.isActive, true),
          lte(teacherSchools.hireDate, last),
          or(isNull(teacherSchools.contractEndDate), gte(teacherSchools.contractEndDate, first)),
        ),
      );
    const staff = await db
      .select({ workerId: workers.id, salary: workers.salary })
      .from(workers)
      .where(eq(workers.subSchoolId, subSchoolId));

    // The salaries on file are in the currency of the school; a line can be put in another after.
    const { id: currencyId } = await defaultCurrencyOf(subSchoolId);
    const periodStart = new Date(`${first}T00:00:00Z`);
    const periodEnd = new Date(`${last}T23:59:59Z`);
    const base = { subSchoolId, month, periodStart, periodEnd, currencyId };
    const values = [
      ...teachersAtWork.map((t) => ({
        ...base,
        teacherId: t.teacherId,
        baseAmount: money(t.salary).toFixed(2),
        amount: money(t.salary).toFixed(2),
      })),
      ...staff.map((w) => ({
        ...base,
        workerId: w.workerId,
        baseAmount: money(w.salary).toFixed(2),
        amount: money(w.salary).toFixed(2),
      })),
    ];
    if (values.length === 0) return { created: 0 };

    // A person who has a line already, not cancelled, hits the unique index and is skipped.
    const created = await db
      .insert(payrolls)
      .values(values)
      .onConflictDoNothing()
      .returning({ id: payrolls.id });
    return { created: created.length };
  }

  /** Changes what is added and taken off a line that is still waiting; the net follows. */
  async update(id: string, subSchoolId: string, input: UpdatePayrollDto) {
    const { line } = await this.rowOf(id, subSchoolId);
    if (line.status !== 'PENDING') {
      throw new AppError('CONFLICT', 'Seule une ligne en attente se modifie', 409);
    }

    if (input.currencyId) await assertCurrencyOffered(input.currencyId);
    const currencyId = input.currencyId ?? line.currencyId;
    // The salary on file has no currency: it is the school's own, so it is only kept from there.
    if (input.saveAsSalary && currencyId !== (await defaultCurrencyOf(subSchoolId)).id) {
      throw new AppError(
        'BAD_REQUEST',
        'Le salaire de référence se note dans la monnaie de l’école',
        400,
      );
    }
    const baseAmount =
      input.baseAmount !== undefined ? cents(input.baseAmount) : cents(line.baseAmount);
    const bonus = input.bonus !== undefined ? cents(input.bonus) : cents(line.bonus);
    const deduction =
      input.deduction !== undefined ? cents(input.deduction) : cents(line.deduction);
    const net = baseAmount + bonus - deduction;
    if (net < 0) {
      throw new AppError('INVALID_STATE', 'Les retenues dépassent ce qui est dû', 422);
    }

    await db.transaction(async (tx) => {
      await tx
        .update(payrolls)
        .set({
          baseAmount: fixed(baseAmount),
          bonus: fixed(bonus),
          deduction: fixed(deduction),
          amount: fixed(net),
          currencyId,
          ...(input.note !== undefined && { note: input.note || null }),
        })
        .where(and(eq(payrolls.id, id), eq(payrolls.status, 'PENDING')));

      // The base of a month is for that month, unless it is kept as the salary of the person.
      if (input.saveAsSalary) {
        if (line.workerId) {
          await tx
            .update(workers)
            .set({ salary: fixed(baseAmount) })
            .where(and(eq(workers.id, line.workerId), eq(workers.subSchoolId, subSchoolId)));
        } else if (line.teacherId) {
          await tx
            .update(teacherSchools)
            .set({ salary: fixed(baseAmount) })
            .where(
              and(
                eq(teacherSchools.teacherId, line.teacherId),
                eq(teacherSchools.subSchoolId, subSchoolId),
              ),
            );
        }
      }
    });
    return view(await this.rowOf(id, subSchoolId));
  }

  /** Pays a line: it becomes paid, and the salary is written among the expenses of the cash. */
  async pay(id: string, subSchoolId: string, userId: string, input: PayPayrollDto) {
    const row = await this.rowOf(id, subSchoolId);
    const { line } = row;
    if (line.status !== 'PENDING') {
      throw new AppError('CONFLICT', 'Cette ligne n’est plus en attente', 409);
    }
    if (cents(line.amount) <= 0) {
      throw new AppError('INVALID_STATE', 'Il n’y a rien à payer sur cette ligne', 422);
    }
    const name = view(row).name;

    await db.transaction(async (tx) => {
      const [claimed] = await tx
        .update(payrolls)
        .set({ status: 'PAID', method: input.method, paidAt: new Date(), paidBy: userId })
        .where(and(eq(payrolls.id, id), eq(payrolls.status, 'PENDING')))
        .returning({ id: payrolls.id });
      if (!claimed) throw new AppError('CONFLICT', 'Cette ligne n’est plus en attente', 409);

      const [expense] = await tx
        .insert(expenses)
        .values({
          subSchoolId,
          expenseDate: input.paymentDate ?? today(),
          category: 'SALARIES',
          label: `Salaire ${line.month} — ${name}`,
          amount: line.amount,
          currencyId: line.currencyId,
          method: input.method,
          payee: name,
          recordedBy: userId,
        })
        .returning({ id: expenses.id });
      await tx.update(payrolls).set({ expenseId: expense!.id }).where(eq(payrolls.id, id));
    });
    return view(await this.rowOf(id, subSchoolId));
  }

  /** Cancels a line; when it was paid, the expense it wrote is voided with it. */
  async cancel(id: string, subSchoolId: string, userId: string, reason: string) {
    const { line } = await this.rowOf(id, subSchoolId);
    if (line.status === 'CANCELLED') {
      throw new AppError('CONFLICT', 'Cette ligne est déjà annulée', 409);
    }

    await db.transaction(async (tx) => {
      if (line.status === 'PAID' && line.expenseId) {
        await tx
          .update(expenses)
          .set({ voidedAt: new Date(), voidedBy: userId, voidReason: `Paie annulée : ${reason}` })
          .where(and(eq(expenses.id, line.expenseId), isNull(expenses.voidedAt)));
      }
      await tx
        .update(payrolls)
        .set({ status: 'CANCELLED', cancelReason: reason })
        .where(eq(payrolls.id, id));
    });
    return view(await this.rowOf(id, subSchoolId));
  }
}
