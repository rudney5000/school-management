import {
  withPeriodRules,
  type CorrectionContext,
} from '@/modules/academic-periods/period-correction';
import { assertDirectEditAllowed } from '@/lib/sync/direct-edit';
import { and, eq, getTableColumns, inArray, sql } from 'drizzle-orm';
import { db } from '@/db';
import { AppError } from '@/shared/errors/app-error';
import { examResults, exams } from '@/db/schema/exam';
import {
  BulkUpsertExamResultsInput,
  CreateExamInput,
  UpdateExamInput,
} from '@/modules/exams/exams.schema';
import { mapExamTypeToGradeType } from '@/modules/exams/exam-type-to-grade-type.mapper';
import { GradesService } from '@/modules/grades/grades.service';
import {
  classCourses,
  courses,
  enrollments,
  isEnrollmentOfYear,
  parentStudents,
  teachers,
  users,
  workers,
} from '@/db/schema';
import { schoolYearOf } from '@/shared/utils/school-year';
import { assertInCampus } from '@/shared/utils/campus-ownership';
import { teacherOfAccount } from '@/shared/utils/resolvers/entry-teacher.resolver';
import { currentClassIdsOf } from '@/modules/classes/class-links';
import { effectiveTeacherId, teacherOfClassCourse } from '@/modules/classes/class-course-teacher';

/** Who may enter the results of a regular exam, on top of the course's teacher (ADR-010 D4). */
const DELEGATE_ROLES = ['admin', 'director', 'super_admin'];

/**
 * The results of a regular exam are entered by the teacher of the subject in that class, or by
 * the school's management for them (delegated entry). A subject with no teacher assigned stays
 * open to any teacher of the sub-school, so nobody is blocked.
 */
export async function assertMayEnterResults(
  courseId: string,
  classId: string,
  subSchoolId: string,
  userId: string,
  userRole: string,
): Promise<void> {
  if (DELEGATE_ROLES.includes(userRole)) return;

  if (userRole !== 'teacher') {
    throw new AppError(
      'FORBIDDEN',
      'Seul le professeur du cours ou la direction peut saisir les notes de cet examen',
      403,
    );
  }

  const own = await teacherOfAccount(userId, subSchoolId);
  const taughtBy = await teacherOfClassCourse(classId, courseId);

  if (taughtBy && taughtBy !== own) {
    throw new AppError(
      'FORBIDDEN',
      'Seul le professeur de ce cours peut saisir les notes de cet examen',
      403,
    );
  }
}

export type ExamRecord = typeof exams.$inferSelect;
export type ExamResultRecord = typeof examResults.$inferSelect;

export class ExamsService {
  async findAll(
    subSchoolId: string,
    filters?: { classId?: string; teacherUserId?: string; onlyClassIds?: string[] | null },
  ): Promise<ExamRecord[]> {
    let teacherId: string | undefined;

    if (filters?.onlyClassIds && filters.onlyClassIds.length === 0) return [];

    if (filters?.teacherUserId) {
      const [user] = await db
        .select({ teacherId: users.teacherId })
        .from(users)
        .where(eq(users.id, filters.teacherUserId));

      if (!user?.teacherId) {
        return [];
      }
      teacherId = user.teacherId;
    }

    const rows = await db
      .select({ exam: exams })
      .from(exams)
      .innerJoin(courses, eq(exams.courseId, courses.id))
      .leftJoin(
        classCourses,
        and(eq(classCourses.courseId, exams.courseId), eq(classCourses.classId, exams.classId)),
      )
      .where(
        and(
          eq(exams.subSchoolId, subSchoolId),
          filters?.classId ? eq(exams.classId, filters.classId) : undefined,
          filters?.onlyClassIds ? inArray(exams.classId, filters.onlyClassIds) : undefined,
          teacherId ? eq(effectiveTeacherId, teacherId) : undefined,
        ),
      );

    return rows.map((r) => r.exam);
  }

  async findById(id: string, subSchoolId: string): Promise<ExamRecord> {
    const [exam] = await db
      .select()
      .from(exams)
      .where(and(eq(exams.id, id), eq(exams.subSchoolId, subSchoolId)));

    if (!exam) {
      throw new AppError('NOT_FOUND', 'Examen introuvable', 404);
    }

    return exam;
  }

  async create(
    input: CreateExamInput & { subSchoolId: string; createdBy: string },
  ): Promise<ExamRecord> {
    const [exam] = await db
      .insert(exams)
      .values({
        title: input.title,
        type: input.type,
        courseId: input.courseId,
        classId: input.classId,
        subSchoolId: input.subSchoolId,
        academicPeriodId: input.academicPeriodId,
        examDate: input.examDate,
        durationMinutes: input.durationMinutes,
        maxScore: String(input.maxScore),
        coefficient: String(input.coefficient),
        isLiveSession: input.isLiveExam,
        liveUrl: input.liveUrl,
        createdBy: input.createdBy,
        retakeOfExamId: input.retakeOfExamId ?? null,
      })
      .returning();

    return exam;
  }

  async update(id: string, subSchoolId: string, input: UpdateExamInput): Promise<ExamRecord> {
    await this.findById(id, subSchoolId);

    const [exam] = await db
      .update(exams)
      .set({
        ...input,
        ...(input.maxScore !== undefined && { maxScore: String(input.maxScore) }),
        ...(input.coefficient !== undefined && { coefficient: String(input.coefficient) }),
        updatedAt: new Date(),
      })
      .where(and(eq(exams.id, id), eq(exams.subSchoolId, subSchoolId)))
      .returning();

    return exam;
  }

  async delete(id: string, subSchoolId: string): Promise<void> {
    await this.findById(id, subSchoolId);

    await db.delete(exams).where(and(eq(exams.id, id), eq(exams.subSchoolId, subSchoolId)));
  }

  async resolveExamsForParent(userId: string, subSchoolId: string): Promise<ExamRecord[]> {
    const [userRecord] = await db
      .select({ parentId: users.parentId })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!userRecord?.parentId) {
      throw new AppError('FORBIDDEN', 'Aucun profil parent associé à ce compte', 403);
    }

    const childLinks = await db
      .select({ studentId: parentStudents.studentId })
      .from(parentStudents)
      .where(eq(parentStudents.parentId, userRecord.parentId));

    const studentIds = childLinks.map((l) => l.studentId);
    if (studentIds.length === 0) return [];

    const classIds = await currentClassIdsOf(studentIds);
    if (classIds.length === 0) return [];

    return db
      .select()
      .from(exams)
      .where(and(inArray(exams.classId, classIds), eq(exams.subSchoolId, subSchoolId)));
  }
}

type ExamStatusValue = 'scheduled' | 'ongoing' | 'completed' | 'cancelled';

export class ExamResultsService {
  constructor(private readonly gradesService: GradesService = new GradesService()) {}

  async findByExam(
    examId: string,
    subSchoolId: string,
  ): Promise<(ExamResultRecord & { gradedByName: string | null })[]> {
    const [exam] = await db
      .select()
      .from(exams)
      .where(and(eq(exams.id, examId), eq(exams.subSchoolId, subSchoolId)));

    if (!exam) {
      throw new AppError('NOT_FOUND', 'Examen introuvable', 404);
    }

    // Who entered each result, by name, so a teacher sees what someone else
    // entered for them (ADR-010 D4). The email is never shown in its place.
    return db
      .select({
        ...getTableColumns(examResults),
        gradedByName: sql<string | null>`coalesce(
          nullif(concat_ws(' ', ${workers.firstName}, ${workers.lastName}), ''),
          nullif(concat_ws(' ', ${teachers.firstName}, ${teachers.lastName}), ''),
          ${users.username}
        )`,
      })
      .from(examResults)
      .leftJoin(users, eq(users.id, examResults.gradedBy))
      .leftJoin(workers, eq(workers.id, users.workerId))
      .leftJoin(teachers, eq(teachers.id, users.teacherId))
      .where(eq(examResults.examId, examId));
  }

  async findByStudent(studentId: string, subSchoolId: string): Promise<ExamResultRecord[]> {
    return db
      .select({
        id: examResults.id,
        examId: examResults.examId,
        studentId: examResults.studentId,
        score: examResults.score,
        comment: examResults.comment,
        gradedBy: examResults.gradedBy,
        gradedAt: examResults.gradedAt,
        createdAt: examResults.createdAt,
        updatedAt: examResults.updatedAt,
        examTitle: exams.title,
        examType: exams.type,
        examDate: exams.examDate,
        maxScore: exams.maxScore,
        coefficient: exams.coefficient,
        courseId: exams.courseId,
      })
      .from(examResults)
      .innerJoin(exams, eq(examResults.examId, exams.id))
      .where(and(eq(examResults.studentId, studentId), eq(exams.subSchoolId, subSchoolId)));
  }

  async bulkUpsert(
    input: BulkUpsertExamResultsInput,
    subSchoolId: string,
    gradedBy: string,
    userRole: string,
    correction?: CorrectionContext,
  ): Promise<ExamResultRecord[]> {
    await assertDirectEditAllowed(subSchoolId);
    const [exam] = await db
      .select()
      .from(exams)
      .where(and(eq(exams.id, input.examId), eq(exams.subSchoolId, subSchoolId)));

    if (!exam) {
      throw new AppError('NOT_FOUND', 'Examen introuvable', 404);
    }

    await assertInCampus(subSchoolId, {
      studentIds: input.results.map((result) => result.studentId),
    });

    const isRetake = exam.retakeOfExamId !== null;
    const staffRoles = ['admin', 'director', 'worker', 'secretary', 'super_admin'];

    if (isRetake && !staffRoles.includes(userRole)) {
      throw new AppError(
        'FORBIDDEN',
        "Seul le staff peut saisir les notes d'un examen de rattrapage",
        403,
      );
    }

    if (!isRetake) {
      await assertMayEnterResults(exam.courseId, exam.classId, subSchoolId, gradedBy, userRole);
    }

    const max = Number(exam.maxScore);
    for (const r of input.results) {
      if (r.score !== null && r.score > max) {
        throw new AppError(
          'VALIDATION_ERROR',
          `Score ${r.score} dépasse le maximum autorisé (${max})`,
          422,
        );
      }
    }

    const rows = input.results.map((r) => ({
      examId: input.examId,
      studentId: r.studentId,
      score: r.score !== null ? String(r.score) : null,
      comment: r.comment ?? null,
      gradedBy,
      gradedAt: new Date(),
    }));

    const results = await withPeriodRules(exam.academicPeriodId, correction, (exec) =>
      exec
        .insert(examResults)
        .values(rows)
        .onConflictDoUpdate({
          target: [examResults.examId, examResults.studentId],
          set: {
            score: sql`excluded.score`,
            comment: sql`excluded."comment"`,
            gradedBy: sql`excluded.graded_by`,
            gradedAt: sql`excluded.graded_at`,
            updatedAt: new Date(),
          },
        })
        .returning(),
    );

    await this.syncExamCompletionStatus(exam.id, exam.classId, exam.examDate, exam.status);
    await this.syncToGrades(exam, input.results, subSchoolId, gradedBy, correction);

    return results;
  }

  private async syncToGrades(
    exam: ExamRecord,
    results: BulkUpsertExamResultsInput['results'],
    subSchoolId: string,
    gradedBy: string,
    correction?: CorrectionContext,
  ): Promise<void> {
    if (!exam.academicPeriodId) {
      return;
    }

    // The grades are for the teacher of the subject in this class, whoever typed the results: a
    // director entering them is a delegated entry (ADR-010 D4).
    const teacherId = await teacherOfClassCourse(exam.classId, exam.courseId);

    await this.gradesService.bulkCreate(
      {
        courseId: exam.courseId,
        classId: exam.classId,
        academicPeriodId: exam.academicPeriodId,
        examId: exam.id,
        gradeType: mapExamTypeToGradeType(exam.type),
        maxScore: Number(exam.maxScore),
        coefficient: Number(exam.coefficient),
        results: results.map((r) => ({
          studentId: r.studentId,
          score: r.score,
          comment: r.comment ?? null,
        })),
      },
      subSchoolId,
      gradedBy,
      teacherId,
      correction,
    );
  }

  private async syncExamCompletionStatus(
    examId: string,
    classId: string,
    examDate: Date,
    currentStatus: ExamStatusValue,
  ): Promise<void> {
    if (currentStatus === 'cancelled') {
      return;
    }

    const [{ studentCount }] = await db
      .select({ studentCount: sql<number>`count(*)::int` })
      .from(enrollments)
      .where(and(eq(enrollments.classId, classId), isEnrollmentOfYear(schoolYearOf(examDate))));

    const [{ gradedCount }] = await db
      .select({ gradedCount: sql<number>`count(*)::int` })
      .from(examResults)
      .where(and(eq(examResults.examId, examId), sql`${examResults.score} is not null`));

    const isFullyGraded = studentCount > 0 && gradedCount >= studentCount;

    let newStatus: ExamStatusValue = currentStatus;
    if (isFullyGraded) {
      newStatus = 'completed';
    } else if (currentStatus === 'completed') {
      newStatus = 'ongoing';
    }

    if (newStatus !== currentStatus) {
      await db
        .update(exams)
        .set({ status: newStatus, updatedAt: new Date() })
        .where(eq(exams.id, examId));
    }
  }
}
