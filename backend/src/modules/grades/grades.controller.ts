import { correctionOf } from '@/modules/academic-periods/period-correction';
import type { Request, Response } from 'express';
import { asyncHandler } from '@/shared/utils/async-handler';
import { respond } from '@/shared/utils/respond';
import { GradesService } from './grades.service';
import type { CreateGradeInput, UpdateGradeInput, BulkCreateGradesInput } from './grades.schema';
import { resolveSubSchoolId } from '@/shared/utils/resolvers/subSchoolId/subSchool.resolver';
import { resolveEntryTeacher } from '@/shared/utils/resolvers/entry-teacher.resolver';
import { readableStudentIds, teacherScope } from '@/shared/utils/resolvers/readable-students';
import { assertInCampus } from '@/shared/utils/campus-ownership';
import { AppError } from '@/shared/errors/app-error';
import { assertMayEnterResults } from '@/modules/exams/exams.service';
import { teacherOfClassCourse } from '@/modules/classes/class-course-teacher';

export class GradesController {
  private readonly service = new GradesService();

  getAll = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const { classId, courseId, academicPeriodId, studentId } = req.query as Record<string, string>;
    const data = await this.service.findAll(
      subSchoolId,
      { classId, courseId, academicPeriodId, studentId },
      (await readableStudentIds(req.user!)) ?? undefined,
      (await teacherScope(req.user!))?.teacherId,
    );
    respond(res, data);
  });

  getById = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const data = await this.service.findById(req.params.id, subSchoolId);
    const readable = await readableStudentIds(req.user!);
    const scope = await teacherScope(req.user!);
    if (
      (readable && !readable.includes(data.studentId)) ||
      (scope &&
        (!scope.teacherId ||
          (await teacherOfClassCourse(data.classId, data.courseId)) !== scope.teacherId))
    ) {
      throw new AppError('FORBIDDEN', 'Accès refusé', 403);
    }
    respond(res, data);
  });

  create = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const body = req.body as CreateGradeInput;
    await assertInCampus(subSchoolId, { ...body, studentIds: [body.studentId] });
    await assertMayEnterResults(
      body.courseId,
      body.classId,
      subSchoolId,
      req.user!.id,
      req.user!.role,
    );
    const teacherId = await resolveEntryTeacher(req, subSchoolId, body.teacherId);
    const data = await this.service.create(
      { ...body, subSchoolId, teacherId, gradedBy: req.user!.id },
      correctionOf(req),
    );
    respond(res, data, 201);
  });

  bulkCreate = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const body = req.body as BulkCreateGradesInput;
    await assertInCampus(subSchoolId, {
      ...body,
      studentIds: body.results.map((result) => result.studentId),
    });
    await assertMayEnterResults(
      body.courseId,
      body.classId,
      subSchoolId,
      req.user!.id,
      req.user!.role,
    );
    const teacherId = await resolveEntryTeacher(req, subSchoolId, body.teacherId);
    const data = await this.service.bulkCreate(
      body,
      subSchoolId,
      req.user!.id,
      teacherId,
      correctionOf(req),
    );
    respond(res, data, 201);
  });

  update = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const { teacherId: requested, ...changes } = req.body as UpdateGradeInput;
    await assertInCampus(subSchoolId, changes);
    const grade = await this.service.findById(req.params.id, subSchoolId);
    await assertMayEnterResults(
      grade.courseId,
      grade.classId,
      subSchoolId,
      req.user!.id,
      req.user!.role,
    );
    // Only a teacher, or a delegate naming one, changes whom the grade is for.
    const teacherId =
      req.user!.role === 'teacher' || requested
        ? await resolveEntryTeacher(req, subSchoolId, requested)
        : undefined;
    const data = await this.service.update(
      req.params.id,
      subSchoolId,
      changes,
      { gradedBy: req.user!.id, teacherId },
      correctionOf(req),
    );
    respond(res, data);
  });

  remove = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const grade = await this.service.findById(req.params.id, subSchoolId);
    await assertMayEnterResults(
      grade.courseId,
      grade.classId,
      subSchoolId,
      req.user!.id,
      req.user!.role,
    );
    await this.service.delete(req.params.id, subSchoolId, req.user!.id, correctionOf(req));
    res.status(204).send();
  });
}
