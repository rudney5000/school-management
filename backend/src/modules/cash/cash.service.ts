import { and, desc, eq, gte, isNull, lt, lte, sql } from 'drizzle-orm';
import { db } from '@/db';
import { expenses, payments, students } from '@/db/schema';
import { schoolIdentity } from '@/modules/documents/collectors/school-identity';
import { defaultCurrencyOf, inCurrency } from '@/modules/currencies/school-currency';
import { AppError } from '@/shared/errors/app-error';
import {
  EXPENSE_CATEGORIES,
  METHODS,
  type CreateExpenseDto,
  type ExpenseQuery,
  type JournalQuery,
} from './cash.schema';

/** Money is kept with two decimals; sums are rounded so that 0.1 + 0.2 reads 0.3. */
const money = (value: unknown): number => Math.round(Number(value ?? 0) * 100) / 100;

const today = (): string => new Date().toISOString().slice(0, 10);
const startOf = (day: string): Date => new Date(`${day}T00:00:00Z`);
const dayAfter = (day: string): Date => new Date(startOf(day).getTime() + 86_400_000);

/** The money of a payment with no method written is counted apart: it is not known to be cash. */
type ReceiptMethod = (typeof METHODS)[number] | 'UNSPECIFIED';

const view = (row: typeof expenses.$inferSelect) => ({
  ...row,
  amount: money(row.amount),
  createdAt: row.createdAt.toISOString(),
  voidedAt: row.voidedAt?.toISOString() ?? null,
});

export class CashService {
  async createExpense(subSchoolId: string, userId: string, input: CreateExpenseDto) {
    const [row] = await db
      .insert(expenses)
      .values({
        subSchoolId,
        expenseDate: input.expenseDate ?? today(),
        category: input.category,
        label: input.label,
        amount: input.amount.toFixed(2),
        method: input.method,
        payee: input.payee ?? null,
        recordedBy: userId,
      })
      .returning();
    return view(row!);
  }

  async listExpenses(subSchoolId: string, query: ExpenseQuery) {
    const rows = await db
      .select()
      .from(expenses)
      .where(
        and(
          eq(expenses.subSchoolId, subSchoolId),
          query.includeVoided ? undefined : isNull(expenses.voidedAt),
          query.from ? gte(expenses.expenseDate, query.from) : undefined,
          query.to ? lte(expenses.expenseDate, query.to) : undefined,
          query.category ? eq(expenses.category, query.category) : undefined,
        ),
      )
      .orderBy(desc(expenses.expenseDate), desc(expenses.createdAt));
    return rows.map(view);
  }

  /** An expense is never deleted: it is voided, with its reason, and stays in the list on request. */
  async voidExpense(id: string, subSchoolId: string, userId: string, reason: string) {
    const [found] = await db
      .select()
      .from(expenses)
      .where(and(eq(expenses.id, id), eq(expenses.subSchoolId, subSchoolId)));
    if (!found) throw new AppError('NOT_FOUND', 'Dépense introuvable', 404);
    if (found.voidedAt) throw new AppError('CONFLICT', 'Dépense déjà annulée', 409);

    const [row] = await db
      .update(expenses)
      .set({ voidedAt: new Date(), voidedBy: userId, voidReason: reason })
      .where(and(eq(expenses.id, id), isNull(expenses.voidedAt)))
      .returning();
    return view(row!);
  }

  /** What came in (payments received) and went out (expenses) over a period, day by day. */
  async journal(subSchoolId: string, { from, to }: JournalQuery) {
    // The journal is kept in the school's own currency. What was received in another one is on
    // the account of the student, and is not added here: it is not the same money.
    const own = await defaultCurrencyOf(subSchoolId);
    const received = (extra: ReturnType<typeof and>) =>
      db
        .select({
          method: payments.method,
          day: sql<string>`to_char(${payments.paymentDate}, 'YYYY-MM-DD')`,
          total: sql<string>`sum(${payments.amount})`,
        })
        .from(payments)
        .innerJoin(students, eq(students.id, payments.studentId))
        .where(
          and(
            eq(students.subSchoolId, subSchoolId),
            eq(payments.status, 'PAID'),
            inCurrency(payments.currencyId, own.id),
            extra,
          ),
        )
        .groupBy(payments.method, sql`to_char(${payments.paymentDate}, 'YYYY-MM-DD')`);
    const spent = (extra: ReturnType<typeof and>) =>
      db
        .select({
          category: expenses.category,
          method: expenses.method,
          day: expenses.expenseDate,
          total: sql<string>`sum(${expenses.amount})`,
        })
        .from(expenses)
        .where(and(eq(expenses.subSchoolId, subSchoolId), isNull(expenses.voidedAt), extra))
        .groupBy(expenses.category, expenses.method, expenses.expenseDate);

    const [inPeriod, before, outPeriod, outBefore, identity] = await Promise.all([
      received(
        and(gte(payments.paymentDate, startOf(from)), lt(payments.paymentDate, dayAfter(to))),
      ),
      received(lt(payments.paymentDate, startOf(from))),
      spent(and(gte(expenses.expenseDate, from), lte(expenses.expenseDate, to))),
      spent(lt(expenses.expenseDate, from)),
      schoolIdentity(subSchoolId),
    ]);

    const byMethod = Object.fromEntries(
      [...METHODS, 'UNSPECIFIED'].map((method) => [method, 0]),
    ) as Record<ReceiptMethod, number>;
    const byCategory = Object.fromEntries(EXPENSE_CATEGORIES.map((c) => [c, 0])) as Record<
      (typeof EXPENSE_CATEGORIES)[number],
      number
    >;
    const days = new Map<string, { receipts: number; expenses: number }>();
    const dayOf = (date: string) => {
      const row = days.get(date) ?? { receipts: 0, expenses: 0 };
      days.set(date, row);
      return row;
    };

    let receiptsTotal = 0;
    let cashIn = 0;
    for (const row of inPeriod) {
      const total = money(row.total);
      byMethod[row.method ?? 'UNSPECIFIED'] = money(byMethod[row.method ?? 'UNSPECIFIED'] + total);
      receiptsTotal = money(receiptsTotal + total);
      if (row.method === 'CASH') cashIn = money(cashIn + total);
      dayOf(row.day).receipts = money(dayOf(row.day).receipts + total);
    }
    let expensesTotal = 0;
    let cashOut = 0;
    for (const row of outPeriod) {
      const total = money(row.total);
      byCategory[row.category] = money(byCategory[row.category] + total);
      expensesTotal = money(expensesTotal + total);
      if (row.method === 'CASH') cashOut = money(cashOut + total);
      dayOf(row.day).expenses = money(dayOf(row.day).expenses + total);
    }

    const sum = (rows: { total: string; method: string | null }[], only?: string) =>
      rows.reduce(
        (acc, row) => (only && row.method !== only ? acc : money(acc + money(row.total))),
        0,
      );
    const opening = money(sum(before) - sum(outBefore));
    const cashOpening = money(sum(before, 'CASH') - sum(outBefore, 'CASH'));
    const balance = money(receiptsTotal - expensesTotal);

    return {
      from,
      to,
      currency: identity?.currency ?? '',
      receipts: { total: receiptsTotal, byMethod },
      expenses: { total: expensesTotal, byCategory },
      balance,
      opening,
      closing: money(opening + balance),
      cash: {
        opening: cashOpening,
        receipts: cashIn,
        expenses: cashOut,
        closing: money(cashOpening + cashIn - cashOut),
      },
      days: [...days.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, row]) => ({
          date,
          receipts: row.receipts,
          expenses: row.expenses,
          balance: money(row.receipts - row.expenses),
        })),
    };
  }
}
