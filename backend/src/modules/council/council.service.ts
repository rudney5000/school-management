import { and, eq, inArray, isNull, or } from 'drizzle-orm';
import { db } from '@/db';
import {
  academicPeriods,
  classes,
  councilDecisions,
  enrollments,
  grades,
  isEnrollmentOfYear,
  students,
} from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';
import { schoolYearOf } from '@/shared/utils/school-year';
import type { FillDecisionDto, SetDecisionDto } from './council.schema';

const notFound = (what: string) => new AppError('NOT_FOUND', `${what} introuvable`, 404);

/** What the class council decided about each student, term by term. */
export class CouncilService {
  /** The school year the period belongs to, once it is known to be one of the school. */
  private async assertPeriodOf(periodId: string, subSchoolId: string) {
    const [row] = await db
      .select({ startDate: academicPeriods.startDate })
      .from(academicPeriods)
      .where(and(eq(academicPeriods.id, periodId), eq(academicPeriods.subSchoolId, subSchoolId)));
    if (!row) throw notFound('Période');
    return schoolYearOf(row.startDate);
  }

  /**
   * The decisions for the term of the students of a class: those enrolled in it, and those it
   * graded, who may have changed class since.
   */
  async ofClass(periodId: string, classId: string, subSchoolId: string) {
    const year = await this.assertPeriodOf(periodId, subSchoolId);
    const [klass] = await db
      .select({ id: classes.id })
      .from(classes)
      .where(and(eq(classes.id, classId), eq(classes.subSchoolId, subSchoolId)));
    if (!klass) throw notFound('Classe');

    const enrolled = db
      .select({ id: enrollments.studentId })
      .from(enrollments)
      .where(and(eq(enrollments.classId, classId), isEnrollmentOfYear(year)));
    const graded = db
      .select({ id: grades.studentId })
      .from(grades)
      .where(and(eq(grades.classId, classId), eq(grades.academicPeriodId, periodId)));

    return db
      .select({
        studentId: councilDecisions.studentId,
        decision: councilDecisions.decision,
        remark: councilDecisions.remark,
        distinction: councilDecisions.distinction,
        warnings: councilDecisions.warnings,
        reprimands: councilDecisions.reprimands,
        exclusionDays: councilDecisions.exclusionDays,
        decidedAt: councilDecisions.decidedAt,
      })
      .from(councilDecisions)
      .where(
        and(
          eq(councilDecisions.academicPeriodId, periodId),
          eq(councilDecisions.subSchoolId, subSchoolId),
          or(
            inArray(councilDecisions.studentId, enrolled),
            inArray(councilDecisions.studentId, graded),
          ),
        ),
      );
  }

  /** Writes what the council recorded for a student and a term, or takes it away when all is empty. */
  async set(
    periodId: string,
    studentId: string,
    subSchoolId: string,
    decidedBy: string,
    input: SetDecisionDto,
  ) {
    await this.assertPeriodOf(periodId, subSchoolId);
    const [student] = await db
      .select({ id: students.id })
      .from(students)
      .where(
        and(
          eq(students.id, studentId),
          eq(students.subSchoolId, subSchoolId),
          isNull(students.deletedAt),
        ),
      );
    if (!student) throw notFound('Élève');

    const conduct = input.warnings + input.reprimands + input.exclusionDays;
    if (input.decision === '' && input.remark === '' && input.distinction === '' && conduct === 0) {
      await db
        .delete(councilDecisions)
        .where(
          and(
            eq(councilDecisions.studentId, studentId),
            eq(councilDecisions.academicPeriodId, periodId),
          ),
        );
      return null;
    }
    if (input.decision === '' && input.remark !== '') {
      throw new AppError('BAD_REQUEST', 'Une remarque sans décision n’a pas de sens', 400);
    }

    const values = {
      decision: input.decision,
      remark: input.remark === '' ? null : input.remark,
      distinction: input.distinction === '' ? null : input.distinction,
      warnings: input.warnings,
      reprimands: input.reprimands,
      exclusionDays: input.exclusionDays,
      decidedBy,
      decidedAt: new Date(),
    };
    const [row] = await db
      .insert(councilDecisions)
      .values({ subSchoolId, studentId, academicPeriodId: periodId, ...values })
      .onConflictDoUpdate({
        target: [councilDecisions.studentId, councilDecisions.academicPeriodId],
        set: values,
      })
      .returning();
    return row!;
  }

  /** Gives one decision to every student of a class who has none for the term yet. */
  async fill(
    periodId: string,
    classId: string,
    subSchoolId: string,
    decidedBy: string,
    input: FillDecisionDto,
  ) {
    const year = await this.assertPeriodOf(periodId, subSchoolId);
    // A student whose term only has the conduct recorded has no decision yet.
    const already = new Set(
      (await this.ofClass(periodId, classId, subSchoolId))
        .filter((d) => d.decision !== '')
        .map((d) => d.studentId),
    );
    const enrolled = await db
      .select({ id: students.id })
      .from(enrollments)
      .innerJoin(students, eq(students.id, enrollments.studentId))
      .where(
        and(
          eq(enrollments.classId, classId),
          isEnrollmentOfYear(year),
          isNull(students.deletedAt),
          eq(students.isActive, true),
        ),
      );
    const todo = enrolled.map((s) => s.id).filter((id) => !already.has(id));
    if (todo.length === 0) return { filled: 0 };

    await db
      .insert(councilDecisions)
      .values(
        todo.map((studentId) => ({
          subSchoolId,
          studentId,
          academicPeriodId: periodId,
          decision: input.decision,
          decidedBy,
        })),
      )
      .onConflictDoUpdate({
        target: [councilDecisions.studentId, councilDecisions.academicPeriodId],
        set: { decision: input.decision, decidedBy, decidedAt: new Date() },
        // Only where the conduct was recorded alone: a decision already taken stays.
        setWhere: eq(councilDecisions.decision, ''),
      });
    return { filled: todo.length };
  }

  /** The decision of one student for a term, for the report card. */
  async forReportCard(studentId: string, periodId: string) {
    const [row] = await db
      .select({
        decision: councilDecisions.decision,
        remark: councilDecisions.remark,
        distinction: councilDecisions.distinction,
        warnings: councilDecisions.warnings,
        reprimands: councilDecisions.reprimands,
        exclusionDays: councilDecisions.exclusionDays,
      })
      .from(councilDecisions)
      .where(
        and(
          eq(councilDecisions.studentId, studentId),
          eq(councilDecisions.academicPeriodId, periodId),
        ),
      );
    return row ?? null;
  }
}
