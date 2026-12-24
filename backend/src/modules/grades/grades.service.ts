import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from '@/db';
import {
  withPeriodRules,
  type CorrectionContext,
} from '@/modules/academic-periods/period-correction';
import { assertDirectEditAllowed } from '@/lib/sync/direct-edit';
import { grades } from '@/db/schema/grades';
import { AppError } from '@/shared/errors/app-error';
import type { CreateGradeInput, UpdateGradeInput, BulkCreateGradesInput } from './grades.schema';
import { academicPeriods } from '@/db/schema/academicPeriod';
import { ClassesService } from '@/modules/classes/classes.service';
import {
  classCourses,
  courses,
  enrollments,
  isActiveEnrollment,
  isEnrollmentOfYear,
} from '@/db/schema';
import { effectiveTeacherId } from '@/modules/classes/class-course-teacher';
import { schoolYearOf } from '@/shared/utils/school-year';
import { chosenScaleOf } from '@/modules/grading/grading.service';
import { coefficientOfClassCourse } from '@/modules/grading/class-course-coefficient';
import { createHash } from 'crypto';

export type GradeRecord = typeof grades.$inferSelect;

export class GradesService {
  private readonly classesService = new ClassesService();

  async findAll(
    subSchoolId: string,
    filters?: {
      classId?: string;
      courseId?: string;
      academicPeriodId?: string;
      studentId?: string;
    },
    /** When set, only the grades of these students: what a student or a parent may read. */
    onlyStudentIds?: string[],
    /**
     * Only the grades of the subjects this teacher teaches in each class: what a teacher may
     * read. `null` is a teacher account with no profile, who reads none.
     */
    onlyTaughtBy?: string | null,
  ): Promise<GradeRecord[]> {
    if (onlyStudentIds?.length === 0 || onlyTaughtBy === null) return [];
    return db
      .select()
      .from(grades)
      .innerJoin(academicPeriods, eq(grades.academicPeriodId, academicPeriods.id))
      .innerJoin(courses, eq(courses.id, grades.courseId))
      .leftJoin(
        classCourses,
        and(eq(classCourses.courseId, grades.courseId), eq(classCourses.classId, grades.classId)),
      )
      .where(
        and(
          eq(academicPeriods.subSchoolId, subSchoolId),
          filters?.classId ? eq(grades.classId, filters.classId) : undefined,
          filters?.courseId ? eq(grades.courseId, filters.courseId) : undefined,
          filters?.academicPeriodId
            ? eq(grades.academicPeriodId, filters.academicPeriodId)
            : undefined,
          filters?.studentId ? eq(grades.studentId, filters.studentId) : undefined,
          onlyStudentIds ? inArray(grades.studentId, onlyStudentIds) : undefined,
          onlyTaughtBy ? eq(effectiveTeacherId, onlyTaughtBy) : undefined,
        ),
      )
      .then((rows) => rows.map((r) => r.grades));
  }

  async ensureBulletinCanBeSigned(
    studentId: string,
    classId: string,
    academicPeriodId: string,
  ): Promise<void> {
    // Enrolled in the class for the year of the period: a student who has moved on keeps the
    // report cards of the class they were in, and one enrolled ahead has none yet.
    const [period] = await db
      .select({ startDate: academicPeriods.startDate })
      .from(academicPeriods)
      .where(eq(academicPeriods.id, academicPeriodId));
    const [enrollment] = await db
      .select()
      .from(enrollments)
      .where(
        and(
          eq(enrollments.studentId, studentId),
          eq(enrollments.classId, classId),
          period ? isEnrollmentOfYear(schoolYearOf(period.startDate)) : isActiveEnrollment(),
        ),
      );

    if (!enrollment) {
      throw new AppError('NOT_FOUND', "L'élève n'est pas inscrit dans cette classe", 404);
    }

    const expectedCourseIds = await this.classesService.getExpectedCourseIds(classId);

    if (expectedCourseIds.length === 0) {
      throw new AppError(
        'CURRICULUM_NOT_CONFIGURED',
        "Aucun cours n'est associé à cette classe (programme non configuré)",
        422,
      );
    }

    const studentGrades = await db
      .select({ courseId: grades.courseId, score: grades.score })
      .from(grades)
      .where(
        and(
          eq(grades.studentId, studentId),
          eq(grades.classId, classId),
          eq(grades.academicPeriodId, academicPeriodId),
        ),
      );

    const gradedCourseIds = new Set(
      studentGrades.filter((g) => g.score !== null).map((g) => g.courseId),
    );

    const missing = expectedCourseIds.filter((c: string) => !gradedCourseIds.has(c));

    if (missing.length > 0) {
      throw new AppError(
        'GRADES_INCOMPLETE',
        `Notes manquantes pour ${missing.length} cours sur ${expectedCourseIds.length}`,
        422,
      );
    }
  }

  async findById(id: string, subSchoolId: string): Promise<GradeRecord> {
    const [row] = await db
      .select()
      .from(grades)
      .innerJoin(academicPeriods, eq(grades.academicPeriodId, academicPeriods.id))
      .where(and(eq(grades.id, id), eq(academicPeriods.subSchoolId, subSchoolId)));

    if (!row) {
      throw new AppError('NOT_FOUND', 'Note introuvable', 404);
    }

    return row.grades;
  }

  async create(
    input: Omit<CreateGradeInput, 'teacherId'> & { gradedBy: string; teacherId: string | null },
    correction?: CorrectionContext,
  ): Promise<GradeRecord> {
    await assertDirectEditAllowed(input.subSchoolId);
    const [period] = await db
      .select()
      .from(academicPeriods)
      .where(
        and(
          eq(academicPeriods.id, input.academicPeriodId),
          eq(academicPeriods.subSchoolId, input.subSchoolId),
        ),
      );

    if (!period) {
      throw new AppError('NOT_FOUND', 'Période académique introuvable', 404);
    }

    // The class sets the weight of a subject once: what is typed gives way to it.
    const classCoefficient = await coefficientOfClassCourse(input.classId, input.courseId);
    const [grade] = await withPeriodRules(input.academicPeriodId, correction, (exec) =>
      exec
        .insert(grades)
        .values({
          subSchoolId: input.subSchoolId,
          studentId: input.studentId,
          courseId: input.courseId,
          classId: input.classId,
          academicPeriodId: input.academicPeriodId,
          gradeType: input.gradeType,
          score: String(input.score),
          maxScore: String(input.maxScore ?? 20),
          coefficient: String(classCoefficient ?? input.coefficient ?? 1),
          comment: input.comment ?? null,
          gradedBy: input.gradedBy,
          teacherId: input.teacherId,
          gradedAt: input.gradedAt ?? new Date(),
        })
        .returning(),
    );

    return grade;
  }

  async bulkCreate(
    input: BulkCreateGradesInput,
    subSchoolId: string,
    gradedBy: string,
    teacherId: string | null,
    correction?: CorrectionContext,
  ): Promise<GradeRecord[]> {
    await assertDirectEditAllowed(subSchoolId);
    const [period] = await db
      .select()
      .from(academicPeriods)
      .where(
        and(
          eq(academicPeriods.id, input.academicPeriodId),
          eq(academicPeriods.subSchoolId, subSchoolId),
        ),
      );

    if (!period) {
      throw new AppError('NOT_FOUND', 'Période académique introuvable', 404);
    }

    const classCoefficient = await coefficientOfClassCourse(input.classId, input.courseId);
    const rows = input.results.map((r) => ({
      subSchoolId: subSchoolId,
      studentId: r.studentId,
      courseId: input.courseId,
      classId: input.classId,
      academicPeriodId: input.academicPeriodId,
      examId: input.examId ?? null,
      gradeType: input.gradeType,
      score: r.score !== null ? String(r.score) : null,
      maxScore: String(input.maxScore ?? 20),
      coefficient: String(classCoefficient ?? input.coefficient ?? 1),
      comment: r.comment ?? null,
      gradedBy,
      teacherId,
      gradedAt: new Date(),
    }));

    return withPeriodRules(input.academicPeriodId, correction, (exec) =>
      exec
        .insert(grades)
        .values(rows)
        .onConflictDoUpdate({
          target: [
            grades.studentId,
            grades.courseId,
            grades.academicPeriodId,
            grades.examId,
            grades.gradeType,
          ],
          set: {
            score: sql`excluded.score`,
            comment: sql`excluded."comment"`,
            gradedBy: sql`excluded.graded_by`,
            // Exam results sync without a teacher: keep the one already recorded.
            teacherId: sql`coalesce(excluded.teacher_id, ${grades.teacherId})`,
            gradedAt: sql`excluded.graded_at`,
            updatedAt: new Date(),
          },
        })
        .returning(),
    );
  }

  /**
   * `gradedBy` follows whoever last changed the grade. `teacherId` only changes
   * when the caller resolved one (undefined leaves it as it is).
   */
  async update(
    id: string,
    subSchoolId: string,
    changes: Omit<UpdateGradeInput, 'teacherId'>,
    author: { gradedBy: string; teacherId: string | null | undefined },
    correction?: CorrectionContext,
  ): Promise<GradeRecord> {
    await assertDirectEditAllowed(subSchoolId);
    const existing = await this.findById(id, subSchoolId);

    const [grade] = await withPeriodRules(existing.academicPeriodId, correction, (exec) =>
      exec
        .update(grades)
        .set({
          ...changes,
          gradedBy: author.gradedBy,
          ...(author.teacherId !== undefined ? { teacherId: author.teacherId } : {}),
          updatedAt: new Date(),
        })
        .where(and(eq(grades.id, id), eq(grades.subSchoolId, subSchoolId)))
        .returning(),
    );

    return grade;
  }

  async delete(
    id: string,
    subSchoolId: string,
    actorId?: string,
    correction?: CorrectionContext,
  ): Promise<void> {
    await assertDirectEditAllowed(subSchoolId);
    const existing = await this.findById(id, subSchoolId);

    await withPeriodRules(
      existing.academicPeriodId,
      correction,
      (exec) => exec.delete(grades).where(eq(grades.id, id)),
      { actorId },
    );
  }
}
