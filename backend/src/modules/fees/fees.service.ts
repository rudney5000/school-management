import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, gte, ilike, inArray, isNull, lt, lte, or, sql } from 'drizzle-orm';
import { db } from '@/db';
import {
  academicPeriods,
  classes,
  classFees,
  enrollments,
  isCurrentEnrollment,
  payments,
  students,
} from '@/db/schema';
import { schoolIdentity } from '@/modules/documents/collectors/school-identity';
import {
  catalogueById,
  defaultCurrencyOf,
  inCurrency,
  toRef,
  type CurrencyRef,
} from '@/modules/currencies/school-currency';
import { AppError } from '@/shared/errors/app-error';
import type { CollectPaymentDto, CreateFeeItemDto, UpdateFeeItemDto } from './fees.schema';
import { feeAppliesToStudent } from './fee-audience';
import { schoolYearMonths, YEAR } from './school-year';
import { schoolYearOf } from '@/shared/utils/school-year';

/** Money is kept with two decimals; sums are rounded so that 0.1 + 0.2 reads 0.3. */
export const money = (value: unknown): number => Math.round(Number(value ?? 0) * 100) / 100;
const cents = (value: number): number => Math.round(value * 100);

/** What counts toward a student's school fees: money received and not given back. */
export const isFeePayment = and(eq(payments.type, 'TUITION'), eq(payments.status, 'PAID'));

/**
 * The fee payments that are for a school year: a month of it, or the whole year when named so.
 * A year starts in August.
 */
export const paidInYear = (year: string) => {
  const first = Number(year.slice(0, 4));
  return or(
    and(gte(payments.feeMonth, `${first}-08`), lte(payments.feeMonth, `${first + 1}-07`)),
    and(
      isNull(payments.feeMonth),
      or(
        eq(payments.feeYear, year),
        // Taken without naming a year (the generic payments): the year of its date.
        and(
          isNull(payments.feeYear),
          gte(payments.paymentDate, new Date(Date.UTC(first, 7, 1))),
          lt(payments.paymentDate, new Date(Date.UTC(first + 1, 7, 1))),
        ),
      ),
    ),
  );
};

export type FeeStatus = 'paid' | 'partial' | 'unpaid';

export const statusOf = (due: number, paid: number): FeeStatus =>
  due > 0 && paid <= 0 ? 'unpaid' : paid >= due ? 'paid' : 'partial';

const notFound = (what: string) => new AppError('NOT_FOUND', `${what} introuvable`, 404);

/** What a student owes: each month, and once for the whole year. */
interface Position {
  monthlyDue: number;
  yearlyDue: number;
  /** Paid for each month, by `YYYY-MM`. */
  byMonth: Map<string, number>;
  /** Paid for the whole year: payments that name no month. */
  yearlyPaid: number;
  paid: number;
}

/**
 * What each student of a campus owes and has paid. A student owes the fee lines of the classes
 * they are enrolled in: some every month, some once a year. Everything is scoped to the campus
 * through the class or the student.
 */
export class FeesService {
  /** A currency of the catalogue as an amount shows it; none is the one the school writes. */
  private async refOf(currencyId: string | null, subSchoolId: string): Promise<CurrencyRef> {
    if (currencyId === null) {
      return { id: null, code: '', symbol: (await schoolIdentity(subSchoolId))?.currency ?? '' };
    }
    const row = (await catalogueById()).get(currencyId);
    if (!row) throw new AppError('BAD_REQUEST', 'Monnaie inconnue', 400);
    return toRef(row);
  }

  /** The currencies these students owe in or have paid in, at least the school's own. */
  private async currenciesOf(studentIds: string[], subSchoolId: string): Promise<CurrencyRef[]> {
    const [owed, paid] = await Promise.all([
      db
        .selectDistinct({ id: classFees.currencyId })
        .from(enrollments)
        .innerJoin(classFees, eq(classFees.classId, enrollments.classId))
        .where(
          and(
            inArray(enrollments.studentId, studentIds),
            isCurrentEnrollment(),
            feeAppliesToStudent,
          ),
        ),
      db
        .selectDistinct({ id: payments.currencyId })
        .from(payments)
        .where(and(inArray(payments.studentId, studentIds), isFeePayment)),
    ]);
    const ids = new Map<string | null, true>();
    for (const row of [...owed, ...paid]) ids.set(row.id, true);
    return this.listOf([...ids.keys()], subSchoolId);
  }

  /** The school's own currency first, then the others by code; the school's own is always there. */
  private async listOf(ids: (string | null)[], subSchoolId: string): Promise<CurrencyRef[]> {
    const own = await defaultCurrencyOf(subSchoolId);
    const wanted = new Set<string | null>([own.id, ...ids]);
    const refs = await Promise.all([...wanted].map((id) => this.refOf(id, subSchoolId)));
    return refs.sort((a, b) =>
      a.id === own.id ? -1 : b.id === own.id ? 1 : a.code.localeCompare(b.code),
    );
  }

  /**
   * The currency a screen is read in: the one asked for, else the school's own when the student
   * has it, else the one they have.
   */
  private async chooseCurrency(
    requested: string | undefined,
    available: CurrencyRef[],
    subSchoolId: string,
  ): Promise<CurrencyRef> {
    if (requested) return this.refOf(requested, subSchoolId);
    const own = await defaultCurrencyOf(subSchoolId);
    return available.find((ref) => ref.id === own.id) ?? available[0] ?? own;
  }

  /** A line is billed in a currency the platform offers, and keeps it. */
  private async assertOffered(currencyId: string): Promise<void> {
    const row = (await catalogueById()).get(currencyId);
    if (!row || !row.isActive) throw new AppError('BAD_REQUEST', 'Monnaie inconnue', 400);
  }

  /** The months of the school year the campus follows fees over. */
  async monthsOf(subSchoolId: string, today = new Date()): Promise<string[]> {
    const periods = await db
      .select({ startDate: academicPeriods.startDate, endDate: academicPeriods.endDate })
      .from(academicPeriods)
      .where(eq(academicPeriods.subSchoolId, subSchoolId));
    return schoolYearMonths(periods, today);
  }

  private async classOf(classId: string, subSchoolId: string) {
    const [row] = await db
      .select({ id: classes.id, name: classes.name })
      .from(classes)
      .where(and(eq(classes.id, classId), eq(classes.subSchoolId, subSchoolId)));
    if (!row) throw notFound('Classe');
    return row;
  }

  private async studentOf(studentId: string, subSchoolId: string) {
    const [row] = await db
      .select({ id: students.id, firstName: students.firstName, lastName: students.lastName })
      .from(students)
      .where(and(eq(students.id, studentId), eq(students.subSchoolId, subSchoolId)));
    if (!row) throw notFound('Élève');
    return row;
  }

  /** A term must be one of the campus: a fee cannot point to another school's period. */
  private async assertPeriodOf(periodId: string, subSchoolId: string) {
    const [row] = await db
      .select({ id: academicPeriods.id })
      .from(academicPeriods)
      .where(and(eq(academicPeriods.id, periodId), eq(academicPeriods.subSchoolId, subSchoolId)));
    if (!row) throw new AppError('BAD_REQUEST', 'Période inconnue pour cette école', 400);
  }

  /**
   * What each of these students owes and has paid, month by month, for the school year of
   * `today`. What was paid for another year, months or the whole year, is not counted.
   */
  private async positionsOf(studentIds: string[], currencyId: string | null, today = new Date()) {
    const year = schoolYearOf(today);
    const positions = new Map<string, Position>();
    for (const id of studentIds) {
      positions.set(id, {
        monthlyDue: 0,
        yearlyDue: 0,
        byMonth: new Map(),
        yearlyPaid: 0,
        paid: 0,
      });
    }
    if (studentIds.length === 0) return positions;

    const owed = await db
      .select({
        studentId: enrollments.studentId,
        frequency: classFees.frequency,
        total: sql<string>`sum(${classFees.amount})`,
      })
      .from(enrollments)
      .innerJoin(classFees, eq(classFees.classId, enrollments.classId))
      .where(
        and(
          inArray(enrollments.studentId, studentIds),
          isCurrentEnrollment(),
          feeAppliesToStudent,
          inCurrency(classFees.currencyId, currencyId),
        ),
      )
      .groupBy(enrollments.studentId, classFees.frequency);
    for (const row of owed) {
      const position = positions.get(row.studentId)!;
      if (row.frequency === 'MONTHLY') position.monthlyDue = money(row.total);
      else position.yearlyDue = money(row.total);
    }

    const received = await db
      .select({
        studentId: payments.studentId,
        month: payments.feeMonth,
        total: sql<string>`sum(${payments.amount})`,
      })
      .from(payments)
      .where(
        and(
          inArray(payments.studentId, studentIds),
          isFeePayment,
          paidInYear(year),
          inCurrency(payments.currencyId, currencyId),
        ),
      )
      .groupBy(payments.studentId, payments.feeMonth);
    for (const row of received) {
      const position = positions.get(row.studentId)!;
      const total = money(row.total);
      position.paid = money(position.paid + total);
      if (row.month) position.byMonth.set(row.month, total);
      else position.yearlyPaid = total;
    }

    return positions;
  }

  /**
   * The fee lines of a class and, for each enrolled student, what is owed, paid and left: for one
   * month, or over the whole school year when no month is given.
   */
  async classSummary(classId: string, subSchoolId: string, month?: string, currencyId?: string) {
    const klass = await this.classOf(classId, subSchoolId);
    const months = await this.monthsOf(subSchoolId);

    const items = await db
      .select()
      .from(classFees)
      .where(eq(classFees.classId, classId))
      .orderBy(asc(classFees.createdAt));

    const enrolled = await db
      .select({ id: students.id, firstName: students.firstName, lastName: students.lastName })
      .from(enrollments)
      .innerJoin(students, eq(students.id, enrollments.studentId))
      .where(and(eq(enrollments.classId, classId), isCurrentEnrollment()))
      .orderBy(asc(students.lastName), asc(students.firstName));

    // The lines of a class may be in several currencies: the list is read in one at a time.
    const available = await this.listOf(
      items.map((item) => item.currencyId),
      subSchoolId,
    );
    const currency = await this.chooseCurrency(currencyId, available, subSchoolId);
    const positions = await this.positionsOf(
      enrolled.map((student) => student.id),
      currency.id,
    );
    const rows = enrolled.map((student) => {
      const position = positions.get(student.id)!;
      const due = month
        ? position.monthlyDue
        : money(position.monthlyDue * months.length + position.yearlyDue);
      const paid = month ? (position.byMonth.get(month) ?? 0) : position.paid;
      return {
        studentId: student.id,
        firstName: student.firstName,
        lastName: student.lastName,
        due,
        paid,
        balance: money(due - paid),
        status: statusOf(due, paid),
      };
    });

    return {
      class: klass,
      currency: currency.symbol,
      currencyId: currency.id,
      currencies: available,
      months,
      month: month ?? null,
      items: await Promise.all(
        items.map(async (item) => ({
          ...item,
          amount: money(item.amount),
          currency: (await this.refOf(item.currencyId, subSchoolId)).symbol,
        })),
      ),
      students: rows,
      totals: {
        due: money(rows.reduce((sum, row) => sum + row.due, 0)),
        paid: money(rows.reduce((sum, row) => sum + row.paid, 0)),
        balance: money(rows.reduce((sum, row) => sum + row.balance, 0)),
      },
    };
  }

  async createItem(classId: string, subSchoolId: string, input: CreateFeeItemDto) {
    await this.classOf(classId, subSchoolId);
    if (input.academicPeriodId) await this.assertPeriodOf(input.academicPeriodId, subSchoolId);
    if (input.currencyId) await this.assertOffered(input.currencyId);
    const currencyId = input.currencyId ?? (await defaultCurrencyOf(subSchoolId)).id;

    const [item] = await db
      .insert(classFees)
      .values({
        subSchoolId,
        classId,
        currencyId,
        label: input.label,
        amount: input.amount.toFixed(2),
        frequency: input.frequency,
        audience: input.audience,
        academicPeriodId: input.academicPeriodId ?? null,
      })
      .returning();
    return {
      ...item!,
      amount: money(item!.amount),
      currency: (await this.refOf(item!.currencyId, subSchoolId)).symbol,
    };
  }

  private async itemOf(id: string, subSchoolId: string) {
    const [item] = await db
      .select()
      .from(classFees)
      .where(and(eq(classFees.id, id), eq(classFees.subSchoolId, subSchoolId)));
    if (!item) throw notFound('Frais');
    return item;
  }

  async updateItem(id: string, subSchoolId: string, input: UpdateFeeItemDto) {
    const current = await this.itemOf(id, subSchoolId);
    // What was paid on the line is in its currency: it stays what it was.
    if (input.currencyId !== undefined && input.currencyId !== current.currencyId) {
      throw new AppError('CONFLICT', 'La monnaie d’une ligne de frais ne change pas', 409);
    }
    if (input.academicPeriodId) await this.assertPeriodOf(input.academicPeriodId, subSchoolId);

    const [item] = await db
      .update(classFees)
      .set({
        ...(input.label !== undefined && { label: input.label }),
        ...(input.amount !== undefined && { amount: input.amount.toFixed(2) }),
        ...(input.frequency !== undefined && { frequency: input.frequency }),
        ...(input.audience !== undefined && { audience: input.audience }),
        ...(input.academicPeriodId !== undefined && { academicPeriodId: input.academicPeriodId }),
        updatedAt: new Date(),
      })
      .where(eq(classFees.id, id))
      .returning();
    return {
      ...item!,
      amount: money(item!.amount),
      currency: (await this.refOf(item!.currencyId, subSchoolId)).symbol,
    };
  }

  async removeItem(id: string, subSchoolId: string) {
    await this.itemOf(id, subSchoolId);
    await db.delete(classFees).where(eq(classFees.id, id));
  }

  /** Looks a student of the campus up by the start of their first or last name. */
  async searchStudents(query: string, subSchoolId: string) {
    const words = query.split(/\s+/).filter(Boolean).slice(0, 3);
    if (query.trim().length < 2) return [];

    // `%` and `_` typed by a person are letters, not wildcards.
    const like = (word: string) => `%${word.replace(/[\\%_]/g, '\\$&')}%`;
    const found = await db
      .select({ id: students.id, firstName: students.firstName, lastName: students.lastName })
      .from(students)
      .where(
        and(
          eq(students.subSchoolId, subSchoolId),
          ...words.map((word) =>
            or(ilike(students.firstName, like(word)), ilike(students.lastName, like(word))),
          ),
        ),
      )
      .orderBy(asc(students.lastName), asc(students.firstName))
      .limit(15);
    if (found.length === 0) return [];

    const enrolled = await db
      .select({ studentId: enrollments.studentId, className: classes.name })
      .from(enrollments)
      .innerJoin(classes, eq(classes.id, enrollments.classId))
      .where(
        and(
          inArray(
            enrollments.studentId,
            found.map((student) => student.id),
          ),
          isCurrentEnrollment(),
        ),
      );
    return found.map((student) => ({
      ...student,
      classes: enrolled.filter((row) => row.studentId === student.id).map((row) => row.className),
    }));
  }

  /** What a student owes month by month and for the year, what they paid, and what is left. */
  async studentAccount(studentId: string, subSchoolId: string, currencyId?: string) {
    const student = await this.studentOf(studentId, subSchoolId);
    const months = await this.monthsOf(subSchoolId);
    // The account is read in one currency at a time: amounts of two currencies are never added.
    const available = await this.currenciesOf([studentId], subSchoolId);
    const currency = await this.chooseCurrency(currencyId, available, subSchoolId);
    const position = (await this.positionsOf([studentId], currency.id)).get(studentId)!;

    const lines = await db
      .select({
        id: classFees.id,
        label: classFees.label,
        amount: classFees.amount,
        frequency: classFees.frequency,
        className: classes.name,
      })
      .from(enrollments)
      .innerJoin(classFees, eq(classFees.classId, enrollments.classId))
      .innerJoin(classes, eq(classes.id, enrollments.classId))
      .where(
        and(
          eq(enrollments.studentId, studentId),
          isCurrentEnrollment(),
          feeAppliesToStudent,
          inCurrency(classFees.currencyId, currency.id),
        ),
      )
      .orderBy(asc(classFees.createdAt));

    const rows = await db
      .select({
        id: payments.id,
        batchId: payments.batchId,
        amount: payments.amount,
        status: payments.status,
        method: payments.method,
        feeMonth: payments.feeMonth,
        paymentDate: payments.paymentDate,
        description: payments.description,
      })
      .from(payments)
      .where(
        and(
          eq(payments.studentId, studentId),
          eq(payments.type, 'TUITION'),
          inCurrency(payments.currencyId, currency.id),
        ),
      )
      .orderBy(desc(payments.paymentDate), desc(payments.createdAt));

    // The payments taken at once are one receipt; a payment from before months has its own.
    const receipts = new Map<
      string,
      {
        id: string;
        amount: number;
        status: string;
        method: string | null;
        paymentDate: Date;
        description: string | null;
        months: string[];
      }
    >();
    for (const row of rows) {
      const id = row.batchId ?? row.id;
      const receipt = receipts.get(id) ?? {
        id,
        amount: 0,
        status: row.status,
        method: row.method,
        paymentDate: row.paymentDate,
        description: row.description,
        months: [],
      };
      receipt.amount = money(receipt.amount + Number(row.amount));
      receipt.months.push(row.feeMonth ?? YEAR);
      receipts.set(id, receipt);
    }

    const monthRows = months.map((month) => {
      const paid = position.byMonth.get(month) ?? 0;
      return {
        month,
        due: position.monthlyDue,
        paid,
        status: statusOf(position.monthlyDue, paid),
      };
    });
    const hasYearly = position.yearlyDue > 0 || position.yearlyPaid > 0;
    const due = money(position.monthlyDue * months.length + position.yearlyDue);

    return {
      student,
      currency: currency.symbol,
      currencyId: currency.id,
      currencies: available,
      months: monthRows,
      yearly: hasYearly
        ? {
            due: position.yearlyDue,
            paid: position.yearlyPaid,
            status: statusOf(position.yearlyDue, position.yearlyPaid),
          }
        : null,
      lines: lines.map((line) => ({ ...line, amount: money(line.amount) })),
      receipts: [...receipts.values()].map((receipt) => ({
        ...receipt,
        months: receipt.months.sort(),
      })),
      due,
      paid: position.paid,
      balance: money(due - position.paid),
      status: statusOf(due, position.paid),
    };
  }

  /**
   * Takes a payment from a student for the months (and/or the year's fees) it names. The money
   * goes to each in turn up to what it still owes, and what is left stays on the last one: a
   * parent who pays three months in one go gets one receipt.
   */
  async collect(
    studentId: string,
    subSchoolId: string,
    receivedBy: string,
    input: CollectPaymentDto,
  ) {
    await this.studentOf(studentId, subSchoolId);
    // Money is taken in the currency of what it pays; the student's only one when none is named.
    const available = await this.currenciesOf([studentId], subSchoolId);
    const currency = await this.chooseCurrency(input.currencyId, available, subSchoolId);
    const position = (await this.positionsOf([studentId], currency.id)).get(studentId)!;

    // The fees of the year first, then the months from the oldest.
    const targets = [...input.months].sort((a, b) =>
      a === YEAR ? -1 : b === YEAR ? 1 : a.localeCompare(b),
    );
    const stillOwed = (target: string) =>
      target === YEAR
        ? cents(position.yearlyDue - position.yearlyPaid)
        : cents(position.monthlyDue - (position.byMonth.get(target) ?? 0));

    let left = cents(input.amount);
    const parts: Array<{ month: string | null; amount: number }> = [];
    targets.forEach((target, index) => {
      if (left <= 0) return;
      const last = index === targets.length - 1;
      const take = last ? left : Math.min(Math.max(stillOwed(target), 0), left);
      if (take <= 0) return;
      parts.push({ month: target === YEAR ? null : target, amount: take });
      left -= take;
    });

    const batchId = randomUUID();
    const paymentDate = input.paymentDate ? new Date(`${input.paymentDate}T12:00:00`) : new Date();
    const created = await db
      .insert(payments)
      .values(
        parts.map((part) => ({
          studentId,
          batchId,
          currencyId: currency.id,
          feeMonth: part.month,
          // A payment of the whole year says which one; a month already does.
          feeYear: part.month === null ? schoolYearOf(new Date()) : null,
          amount: (part.amount / 100).toFixed(2),
          type: 'TUITION' as const,
          status: 'PAID' as const,
          paymentDate,
          method: input.method ?? null,
          description: input.description || null,
          receivedBy,
        })),
      )
      .returning();

    const account = await this.studentAccount(studentId, subSchoolId, currency.id ?? undefined);
    return {
      receiptId: batchId,
      currency: currency.symbol,
      currencyId: currency.id,
      amount: money(input.amount),
      months: created.map((payment) => payment.feeMonth ?? YEAR).sort(),
      paymentDate,
      method: input.method ?? null,
      description: input.description || null,
      balance: account.balance,
    };
  }

  /** A payment taken by mistake stops counting; it stays on the account, marked as given back. */
  async cancelReceipt(id: string, subSchoolId: string) {
    const rows = await db
      .select({ id: payments.id, status: payments.status })
      .from(payments)
      .innerJoin(students, eq(students.id, payments.studentId))
      .where(
        and(
          sql`coalesce(${payments.batchId}, ${payments.id}) = ${id}`,
          eq(students.subSchoolId, subSchoolId),
        ),
      );
    if (rows.length === 0) throw notFound('Paiement');
    const open = rows.filter((row) => row.status === 'PAID');
    if (open.length === 0) throw new AppError('CONFLICT', 'Ce paiement ne compte déjà plus', 409);

    await db
      .update(payments)
      .set({ status: 'REFUNDED' })
      .where(
        inArray(
          payments.id,
          open.map((row) => row.id),
        ),
      );
  }
}
