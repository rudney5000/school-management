import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { renderGradeSheet, type Locale as PdfLocale } from '@school-hub/documents';
import { db } from '@/db';
import {
  academicPeriods,
  classes,
  courses,
  enrollments,
  exams,
  isEnrollmentOfYear,
  students,
  subSchools,
  teachers,
} from '@/db/schema';
import { schoolYearOf } from '@/shared/utils/school-year';
import { AppError } from '@/shared/errors/app-error';
import { assertMayEnterResults } from './exams.service';
import { teacherOfClassCourse } from '@/modules/classes/class-course-teacher';
import { normalizeSheetCode, readSheet, sheetCode, type SheetStudent } from './exam-sheet';

type Who = { userId: string; role: string; subSchoolId: string };

const LOCALES: PdfLocale[] = ['fr', 'en', 'ru', 'ln'];

/**
 * The sheet a teacher fills in by hand, and its reading back (ADR-010 D5): the
 * class list in a fixed order with a code that changes with it, as a PDF made on
 * demand, never stored (ADR-010 D6). Whoever may enter an exam's results may print
 * its sheet and read it back.
 */
export class ExamSheetService {
  private async examOf(examId: string, who: Who) {
    const [exam] = await db
      .select()
      .from(exams)
      .where(and(eq(exams.id, examId), eq(exams.subSchoolId, who.subSchoolId)));
    if (!exam) throw new AppError('NOT_FOUND', 'Examen introuvable', 404);

    const staff = ['admin', 'director', 'worker', 'secretary', 'super_admin'];
    if (exam.retakeOfExamId !== null) {
      if (!staff.includes(who.role)) {
        throw new AppError(
          'FORBIDDEN',
          "Seul le staff peut saisir les notes d'un examen de rattrapage",
          403,
        );
      }
    } else {
      await assertMayEnterResults(
        exam.courseId,
        exam.classId,
        who.subSchoolId,
        who.userId,
        who.role,
      );
    }
    return exam;
  }

  /** The class of the exam, in the order of the sheet: last name, first name, then id. */
  private async studentsOf(classId: string, examDate: Date): Promise<SheetStudent[]> {
    const rows = await db
      .select({ id: students.id, firstName: students.firstName, lastName: students.lastName })
      .from(enrollments)
      .innerJoin(students, eq(students.id, enrollments.studentId))
      .where(
        and(
          eq(enrollments.classId, classId),
          isEnrollmentOfYear(schoolYearOf(examDate)),
          isNull(students.deletedAt),
        ),
      )
      .orderBy(
        asc(sql`lower(${students.lastName})`),
        asc(sql`lower(${students.firstName})`),
        asc(students.id),
      );
    return rows.map((row, index) => ({
      id: row.id,
      number: index + 1,
      name: `${row.lastName.toUpperCase()} ${row.firstName}`,
    }));
  }

  async roster(examId: string, who: Who) {
    const exam = await this.examOf(examId, who);
    const list = await this.studentsOf(exam.classId, exam.examDate);
    return {
      examId: exam.id,
      title: exam.title,
      maxScore: exam.maxScore,
      code: sheetCode(
        exam.id,
        list.map((s) => s.id),
      ),
      students: list,
    };
  }

  async pdf(
    examId: string,
    who: Who,
    locale: string,
  ): Promise<{ bytes: Buffer; filename: string }> {
    const exam = await this.examOf(examId, who);
    const list = await this.studentsOf(exam.classId, exam.examDate);
    const [course] = await db
      .select({ name: courses.name })
      .from(courses)
      .where(eq(courses.id, exam.courseId));
    const teacherId = await teacherOfClassCourse(exam.classId, exam.courseId);
    const [klass] = await db
      .select({ name: classes.name })
      .from(classes)
      .where(eq(classes.id, exam.classId));
    const [school] = await db
      .select({ name: subSchools.name })
      .from(subSchools)
      .where(eq(subSchools.id, who.subSchoolId));
    const [period] = exam.academicPeriodId
      ? await db
          .select({ name: academicPeriods.name })
          .from(academicPeriods)
          .where(eq(academicPeriods.id, exam.academicPeriodId))
      : [];
    const [teacher] = teacherId
      ? await db
          .select({ firstName: teachers.firstName, lastName: teachers.lastName })
          .from(teachers)
          .where(eq(teachers.id, teacherId))
      : [];

    const chosen = LOCALES.includes(locale as PdfLocale) ? (locale as PdfLocale) : 'fr';
    const bytes = await renderGradeSheet({
      locale: chosen,
      schoolName: school?.name ?? 'École',
      className: klass?.name ?? '—',
      courseName: course?.name ?? '—',
      examTitle: exam.title,
      examDate: new Date(exam.examDate).toLocaleDateString(chosen === 'ln' ? 'fr' : chosen, {
        dateStyle: 'medium',
      }),
      periodName: period?.name ?? '—',
      maxScore: exam.maxScore,
      coefficient: exam.coefficient,
      teacherName: teacher ? `${teacher.firstName} ${teacher.lastName}` : null,
      code: sheetCode(
        exam.id,
        list.map((s) => s.id),
      ),
      printedOn: new Date().toISOString(),
      students: list.map(({ number, name }) => ({ number, name })),
    });
    const slug = (text: string) => text.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
    return {
      bytes,
      filename: `feuille-${slug(klass?.name ?? 'classe')}-${slug(course?.name ?? 'cours')}.pdf`,
    };
  }

  /**
   * What was written on a sheet, typed by the administration. Refused when the
   * code is not the current one: the class list changed since the printing, and
   * the numbers of the sheet no longer name the same students.
   */
  async read(examId: string, who: Who, code: string, text: string) {
    const exam = await this.examOf(examId, who);
    const list = await this.studentsOf(exam.classId, exam.examDate);
    const current = sheetCode(
      exam.id,
      list.map((s) => s.id),
    );
    if (normalizeSheetCode(code) !== normalizeSheetCode(current)) {
      throw new AppError(
        'SHEET_OUTDATED',
        'The code does not match the current class list: the sheet was printed before the students changed. Print it again.',
        409,
      );
    }
    return { code: current, ...readSheet(text, list, Number(exam.maxScore)) };
  }
}
