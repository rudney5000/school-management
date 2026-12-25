import { asc, count, eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import { classes, schools, subSchools } from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';
import { schoolYearOf } from '@/shared/utils/school-year';
import { StatisticsService } from '@/modules/statistics/statistics.service';

export type CampusFees = {
  currency: string;
  due: number;
  received: number;
  balance: number;
  collectionRate: number | null;
};

export type CampusOverview = {
  id: string;
  name: string;
  code: string;
  students: number;
  classes: number;
  teachers: number;
  /** Present and late marks out of all marks over the school year; null without a mark. */
  presenceRate: number | null;
  /** Mean of the graded students' year result, in percent; null when none is graded. */
  averagePercent: number | null;
  passRate: number | null;
  /** The collection in the currency of the campus. */
  fees: CampusFees;
  /** The same for each other currency the campus bills in; never added to the one above. */
  otherFees: CampusFees[];
};

export type GroupOverview = {
  school: { id: string; name: string };
  schoolYear: string;
  campuses: CampusOverview[];
  totals: {
    campuses: number;
    students: number;
    classes: number;
    teachers: number;
    presenceRate: number | null;
    averagePercent: number | null;
    passRate: number | null;
    /** One line per currency: campuses of a group may not count in the same one. */
    fees: CampusFees[];
  };
};

const oneDecimal = (value: number) => Math.round(value * 10) / 10;
const rateOf = (part: number, whole: number) =>
  whole === 0 ? null : oneDecimal((part / whole) * 100);

/**
 * The campuses of one school (a group) side by side: what each holds and how it fares this school
 * year, and the group's totals. It reuses the statistics of a campus rather than counting again,
 * so a figure here is the one that campus shows on its own page.
 */
export class GroupService {
  private readonly statistics = new StatisticsService();

  async overview(schoolId: string, year?: string): Promise<GroupOverview> {
    const [school] = await db
      .select({ id: schools.id, name: schools.name })
      .from(schools)
      .where(eq(schools.id, schoolId));
    if (!school) throw new AppError('NOT_FOUND', 'École introuvable', 404);

    const schoolYear = year ?? schoolYearOf(new Date());
    const campusRows = await db
      .select({ id: subSchools.id, name: subSchools.name, code: subSchools.code })
      .from(subSchools)
      .where(eq(subSchools.schoolId, schoolId))
      .orderBy(asc(subSchools.name));
    const ids = campusRows.map((row) => row.id);

    const classCounts =
      ids.length === 0
        ? []
        : await db
            .select({ subSchoolId: classes.subSchoolId, total: count() })
            .from(classes)
            .where(inArray(classes.subSchoolId, ids))
            .groupBy(classes.subSchoolId);
    const classesOf = new Map(classCounts.map((row) => [row.subSchoolId, row.total]));

    const read = await Promise.all(
      campusRows.map(async (row) => {
        const [enrollment, attendance, results, fees, teachers] = await Promise.all([
          this.statistics.enrollment(row.id, schoolYear),
          this.statistics.attendance(row.id, schoolYear),
          this.statistics.results(row.id, schoolYear),
          this.statistics.fees(row.id, schoolYear),
          this.statistics.teachers(row.id, schoolYear),
        ]);
        // What a campus bills in another currency is read for that currency, apart.
        const others = await Promise.all(
          fees.currencies
            .filter((entry) => entry.id !== fees.currencyId)
            .map((entry) => this.statistics.fees(row.id, schoolYear, entry.id ?? undefined)),
        );
        return { row, enrollment, attendance, results, fees, others, teachers };
      }),
    );

    const campuses: CampusOverview[] = read.map(
      ({ row, enrollment, attendance, results, fees, others, teachers }) => ({
        id: row.id,
        name: row.name,
        code: row.code,
        students: enrollment.totals.total,
        classes: classesOf.get(row.id) ?? 0,
        teachers: teachers.totals.total,
        presenceRate: attendance.totals.presenceRate,
        averagePercent: results.totals.averagePercent,
        passRate: results.totals.passRate,
        fees: {
          currency: fees.currency,
          due: fees.totals.due,
          received: fees.totals.received,
          balance: fees.totals.balance,
          collectionRate: fees.totals.collectionRate,
        },
        otherFees: others.map((other) => ({
          currency: other.currency,
          due: other.totals.due,
          received: other.totals.received,
          balance: other.totals.balance,
          collectionRate: other.totals.collectionRate,
        })),
      }),
    );

    // The group's rates come from the counts, not from the mean of the campuses' rates: a large
    // campus weighs more than a small one.
    const marks = read.reduce(
      (sum, { attendance }) => ({
        kept: sum.kept + attendance.totals.present + attendance.totals.late,
        all: sum.all + attendance.totals.total,
      }),
      { kept: 0, all: 0 },
    );
    const graded = read.reduce(
      (sum, { results }) => ({
        students: sum.students + results.totals.graded,
        passed: sum.passed + results.totals.passed,
        percent: sum.percent + (results.totals.averagePercent ?? 0) * results.totals.graded,
      }),
      { students: 0, passed: 0, percent: 0 },
    );

    const byCurrency = new Map<string, CampusFees>();
    for (const { fees, others } of read) {
      for (const each of [fees, ...others]) {
        const line = byCurrency.get(each.currency) ?? {
          currency: each.currency,
          due: 0,
          received: 0,
          balance: 0,
          collectionRate: null,
        };
        line.due += each.totals.due;
        line.received += each.totals.received;
        line.balance += each.totals.balance;
        byCurrency.set(each.currency, line);
      }
    }
    const feeLines = [...byCurrency.values()]
      .map((line) => ({ ...line, collectionRate: rateOf(line.received, line.due) }))
      .sort((a, b) => a.currency.localeCompare(b.currency));

    return {
      school,
      schoolYear,
      campuses,
      totals: {
        campuses: campuses.length,
        students: campuses.reduce((sum, c) => sum + c.students, 0),
        classes: campuses.reduce((sum, c) => sum + c.classes, 0),
        teachers: campuses.reduce((sum, c) => sum + c.teachers, 0),
        presenceRate: rateOf(marks.kept, marks.all),
        averagePercent: graded.students === 0 ? null : oneDecimal(graded.percent / graded.students),
        passRate: rateOf(graded.passed, graded.students),
        fees: feeLines,
      },
    };
  }
}
