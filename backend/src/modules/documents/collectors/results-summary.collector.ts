import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import type { Collector, ResultsSummaryPayload } from '@school-hub/documents';
import { db } from '@/db';
import {
  academicPeriods,
  classes,
  courses,
  enrollments,
  isEnrollmentOfYear,
  students,
} from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';
import { schoolYearOf } from '@/shared/utils/school-year';
import { assertPeriodClosed } from '@/modules/academic-periods/period-state';
import { courseAveragesOfClass, termAveragesOfClass } from '@/modules/grading/term-averages';
import { schoolIdentity } from './school-identity';

interface ResultsSummaryParams {
  academicPeriodId: string;
  classIds?: string[];
  /** Counts only the girls ('F') or only the boys ('M'). */
  sex?: 'F' | 'M';
  /** Judges the students on their average in this course instead of their average of the term. */
  courseId?: string;
}

type Row = ResultsSummaryPayload['rows'][number];
type RetakeRow = ResultsSummaryPayload['retake']['rows'][number];

/** The mark out of 20 from which a student is admitted. */
const PASS_MARK = 10;

const ADMITTED = [18, 17, 16, 15, 14, 13, 12, 11, 10] as const;
const FAILED = [9, 8, 7, 6, 5, 4, 3, 2, 1, 0] as const;
const RETAKE: ReadonlyArray<[key: keyof RetakeRow, from: number]> = [
  ['b980', 9.8],
  ['b960', 9.6],
  ['b940', 9.4],
  ['b920', 9.2],
  ['b900', 9.0],
];

const notFound = (what: string) => new AppError('NOT_FOUND', `${what} introuvable`, 404);
const percentOf = (part: number, whole: number) =>
  whole > 0 ? Math.round((part / whole) * 10000) / 100 : 0;

/** A student of the class, with the average of the term when they have one. */
interface Candidate {
  girl: boolean;
  average: number | null;
}

/** The counts of one class, from its students. Pure, so it can be tested without a database. */
export function summaryOf(name: string, candidates: Candidate[]): { row: Row; retake: RetakeRow } {
  const girls = (list: Candidate[]) => list.filter((c) => c.girl).length;
  const present = candidates.filter((c) => c.average !== null);
  const absent = candidates.filter((c) => c.average === null);
  const average = (c: Candidate) => c.average as number;
  const admitted = present.filter((c) => average(c) >= PASS_MARK);
  const failed = present.filter((c) => average(c) < PASS_MARK);
  const inBand = (list: Candidate[], band: number, top = false) =>
    list.filter((c) => Math.floor(average(c)) === band || (top && Math.floor(average(c)) >= band))
      .length;

  const row: Row = {
    class: name,
    enrolled: { total: candidates.length, girls: girls(candidates) },
    present: { total: present.length, girls: girls(present) },
    absent: { total: absent.length, girls: girls(absent) },
    admitted: {
      ...(Object.fromEntries(
        ADMITTED.map((band) => [`b${band}`, inBand(admitted, band, band === 18)]),
      ) as Record<`b${(typeof ADMITTED)[number]}`, number>),
      total: admitted.length,
      girls: girls(admitted),
      percent: percentOf(admitted.length, present.length),
    },
    failed: {
      ...(Object.fromEntries(FAILED.map((band) => [`b${band}`, inBand(failed, band)])) as Record<
        `b${(typeof FAILED)[number]}`,
        number
      >),
      total: failed.length,
      girls: girls(failed),
      percent: percentOf(failed.length, present.length),
    },
  };

  // Those who failed by a hair, from 9,80 down to 9,00, each column counting all above it.
  const near = failed.filter((c) => average(c) >= RETAKE.at(-1)![1]);
  const retake = {
    class: name,
    ...(Object.fromEntries(
      RETAKE.map(([key, from]) => [key, failed.filter((c) => average(c) >= from).length]),
    ) as Record<'b980' | 'b960' | 'b940' | 'b920' | 'b900', number>),
    total: near.length,
    girls: girls(near),
    percent: percentOf(near.length, present.length),
  } satisfies RetakeRow;
  return { row, retake };
}

/** The sum of the rows of the classes: counts add up, the percentages are those of the whole. */
export function totalOf(rows: Row[]): Row {
  const add = (pick: (row: Row) => number) => rows.reduce((total, row) => total + pick(row), 0);
  const present = add((row) => row.present.total);
  const admitted = add((row) => row.admitted.total);
  const failed = add((row) => row.failed.total);
  return {
    class: 'TOTAL',
    enrolled: { total: add((r) => r.enrolled.total), girls: add((r) => r.enrolled.girls) },
    present: { total: present, girls: add((r) => r.present.girls) },
    absent: { total: add((r) => r.absent.total), girls: add((r) => r.absent.girls) },
    admitted: {
      ...(Object.fromEntries(
        ADMITTED.map((band) => [`b${band}`, add((r) => r.admitted[`b${band}`])]),
      ) as Record<`b${(typeof ADMITTED)[number]}`, number>),
      total: admitted,
      girls: add((r) => r.admitted.girls),
      percent: percentOf(admitted, present),
    },
    failed: {
      ...(Object.fromEntries(
        FAILED.map((band) => [`b${band}`, add((r) => r.failed[`b${band}`])]),
      ) as Record<`b${(typeof FAILED)[number]}`, number>),
      total: failed,
      girls: add((r) => r.failed.girls),
      percent: percentOf(failed, present),
    },
  };
}

export function retakeTotalOf(rows: RetakeRow[], present: number): RetakeRow {
  const add = (pick: (row: RetakeRow) => number) =>
    rows.reduce((total, row) => total + pick(row), 0);
  return {
    class: 'TOTAL',
    b980: add((r) => r.b980),
    b960: add((r) => r.b960),
    b940: add((r) => r.b940),
    b920: add((r) => r.b920),
    b900: add((r) => r.b900),
    total: add((r) => r.total),
    girls: add((r) => r.girls),
    percent: percentOf(
      add((r) => r.total),
      present,
    ),
  };
}

/**
 * Reads the results of a term for the classes of a campus: who was enrolled, who has an average, who
 * is admitted (10 out of 20 or more) and by which band, who failed and who failed by a hair. Every id
 * is checked against the campus, so the id of another school reads as not found.
 */
export class ResultsSummaryCollector implements Collector<
  ResultsSummaryParams,
  ResultsSummaryPayload
> {
  async collect(
    params: ResultsSummaryParams,
    ctx: { subSchoolId: string; preview?: boolean },
  ): Promise<ResultsSummaryPayload> {
    const { subSchoolId } = ctx;
    const school = await schoolIdentity(subSchoolId);
    if (!school) throw notFound('École');

    const [period] = await db
      .select()
      .from(academicPeriods)
      .where(
        and(
          eq(academicPeriods.id, params.academicPeriodId),
          eq(academicPeriods.subSchoolId, subSchoolId),
        ),
      );
    if (!period) throw notFound('Période');
    // What is issued is official: its grades can no longer change. A preview is only a look.
    if (!ctx.preview) await assertPeriodClosed(period.id);
    const year = schoolYearOf(period.startDate);

    const { sex, courseId } = params;
    let subject: string | null = null;
    if (courseId) {
      const [course] = await db
        .select({ name: courses.name })
        .from(courses)
        .where(and(eq(courses.id, courseId), eq(courses.subSchoolId, subSchoolId)));
      if (!course) throw notFound('Matière');
      subject = course.name;
    }

    const wanted = params.classIds ? [...new Set(params.classIds)] : null;
    const classRows = await db
      .select({ id: classes.id, name: classes.name })
      .from(classes)
      .where(
        wanted
          ? and(eq(classes.subSchoolId, subSchoolId), inArray(classes.id, wanted))
          : eq(classes.subSchoolId, subSchoolId),
      )
      .orderBy(asc(classes.name));
    if (wanted && classRows.length !== wanted.length) throw notFound('Classe');

    const rows: Row[] = [];
    const retakeRows: RetakeRow[] = [];
    for (const klass of classRows) {
      const everyone = await db
        .select({ id: students.id, gender: students.gender })
        .from(enrollments)
        .innerJoin(students, eq(students.id, enrollments.studentId))
        .where(
          and(
            eq(enrollments.classId, klass.id),
            isEnrollmentOfYear(year),
            isNull(students.deletedAt),
          ),
        );
      const enrolled = sex
        ? everyone.filter((student) => student.gender === (sex === 'F' ? 'female' : 'male'))
        : everyone;
      // A campus lists every class: those with nobody in them are left out, unless named.
      if (enrolled.length === 0 && !wanted) continue;
      const averages = courseId
        ? await courseAveragesOfClass(klass.id, period.id, courseId)
        : await termAveragesOfClass(klass.id, period.id);
      const { row, retake } = summaryOf(
        klass.name,
        enrolled.map((student) => ({
          girl: student.gender === 'female',
          average: averages.get(student.id) ?? null,
        })),
      );
      rows.push(row);
      retakeRows.push(retake);
    }
    if (rows.length === 0) {
      throw new AppError('BAD_REQUEST', 'Aucune classe avec des élèves pour ce relevé', 400);
    }

    const totals = totalOf(rows);
    return {
      school: { ...school, headName: null },
      period: { name: period.name, schoolYear: year },
      scope: {
        classes: rows.map((row) => row.class).join(', '),
        sexes: sex === 'F' ? 'Féminin' : sex === 'M' ? 'Masculin' : 'Masculin + Féminin',
        subjects: subject ?? 'Toutes les matières',
      },
      rows,
      totals,
      retake: { rows: retakeRows, totals: retakeTotalOf(retakeRows, totals.present.total) },
    };
  }
}
