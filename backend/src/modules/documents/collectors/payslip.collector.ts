import { and, eq } from 'drizzle-orm';
import type { Collector, PayslipPayload } from '@school-hub/documents';
import { db } from '@/db';
import { expenses, payrolls, teachers, workers } from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';
import { schoolYearOf } from '@/shared/utils/school-year';
import { currencyRefOf } from '@/modules/currencies/school-currency';
import { schoolIdentity } from './school-identity';

interface PayslipParams {
  payrollId: string;
}

const notFound = (what: string) => new AppError('NOT_FOUND', `${what} introuvable`, 404);

/** How the pay reached the person, as a phrase. */
const METHOD_LABELS = {
  CASH: 'Espèces',
  MOBILE_MONEY: 'Mobile Money',
  BANK_TRANSFER: 'Virement bancaire',
  OTHER: 'Autre',
} as const;

const money = (value: unknown): number => Math.round(Number(value ?? 0) * 100) / 100;

/** `2026-12` → `décembre 2026`. */
const monthLabel = (month: string): string =>
  new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${month}-01T00:00:00Z`),
  );

/**
 * Reads the pay of one person for one month from the payroll of the campus. Only a line that was
 * paid has a payslip: it says what was paid, and a paid line is no longer changed, so the PDF
 * frozen at issue cannot differ from the books. A line is looked up through the campus, so the id
 * of another school's line reads as not found.
 */
export class PayslipCollector implements Collector<PayslipParams, PayslipPayload> {
  async collect(params: PayslipParams, ctx: { subSchoolId: string }): Promise<PayslipPayload> {
    const [row] = await db
      .select({
        line: payrolls,
        teacher: { id: teachers.id, firstName: teachers.firstName, lastName: teachers.lastName },
        worker: {
          id: workers.id,
          firstName: workers.firstName,
          lastName: workers.lastName,
          jobTitle: workers.jobTitle,
        },
        expenseDate: expenses.expenseDate,
      })
      .from(payrolls)
      .leftJoin(teachers, eq(teachers.id, payrolls.teacherId))
      .leftJoin(workers, eq(workers.id, payrolls.workerId))
      .leftJoin(expenses, eq(expenses.id, payrolls.expenseId))
      .where(and(eq(payrolls.id, params.payrollId), eq(payrolls.subSchoolId, ctx.subSchoolId)));
    if (!row) throw notFound('Ligne de paie');

    const { line } = row;
    if (line.status !== 'PAID') {
      throw new AppError('INVALID_STATE', 'Seule une ligne de paie payée a une fiche de paie', 422);
    }

    const school = await schoolIdentity(ctx.subSchoolId);
    if (!school) throw notFound('École');

    const person = line.teacherId
      ? { ...row.teacher!, position: 'Enseignant(e)' }
      : { ...row.worker!, position: row.worker!.jobTitle ?? 'Personnel' };

    // The pay is printed in the currency it was paid in, not the one the country is read as.
    const currency = await currencyRefOf(line.currencyId, ctx.subSchoolId);

    return {
      school: { ...school, headName: null, currency: currency.symbol },
      employee: {
        id: person.id,
        fullName: `${person.firstName} ${person.lastName}`,
        position: person.position,
      },
      pay: {
        id: line.id,
        month: line.month,
        monthLabel: monthLabel(line.month),
        baseAmount: money(line.baseAmount),
        bonus: money(line.bonus),
        deduction: money(line.deduction),
        net: money(line.amount),
        note: line.note,
        // The day written with the expense of the cash; the moment it was marked paid otherwise.
        paidOn: row.expenseDate ?? (line.paidAt ?? new Date()).toISOString().slice(0, 10),
        methodLabel: METHOD_LABELS[line.method ?? 'CASH'],
        schoolYear: schoolYearOf(new Date(`${line.month}-01T00:00:00Z`)),
      },
    };
  }
}
