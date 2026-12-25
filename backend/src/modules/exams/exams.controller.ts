import { ExamSheetService } from './exam-sheet.service';
import { correctionOf } from '@/modules/academic-periods/period-correction';
import type { Request, Response } from 'express';
import { asyncHandler } from '@/shared/utils/async-handler';
import { respond } from '@/shared/utils/respond';
import { ExamsService, ExamResultsService } from '@/modules/exams/exams.service';
import {
  BulkUpsertExamResultsInput,
  CreateExamInput,
  UpdateExamInput,
} from '@/modules/exams/exams.schema';
import { assertInCampus } from '@/shared/utils/campus-ownership';
import { AppError } from '@/shared/errors/app-error';
import { readableClassIds } from '@/shared/utils/resolvers/readable-students';
import { resolveSubSchoolId } from '@/shared/utils/resolvers/subSchoolId/subSchool.resolver';

export class ExamsController {
  private readonly service = new ExamsService();

  getAll = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const { classId, teacherOnly } = req.query as { classId?: string; teacherOnly?: boolean };

    const data = await this.service.findAll(subSchoolId, {
      classId,
      teacherUserId: teacherOnly ? req.user!.id : undefined,
      onlyClassIds: await readableClassIds(req.user!),
    });
    respond(res, data);
  });

  getById = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const data = await this.service.findById(req.params.id, subSchoolId);
    const onlyClassIds = await readableClassIds(req.user!);
    if (onlyClassIds && !onlyClassIds.includes(data.classId)) {
      throw new AppError('FORBIDDEN', "Vous n'avez pas accès à cet examen", 403);
    }
    respond(res, data);
  });

  getMyChildrenExams = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      throw new AppError('UNAUTHORIZED', 'Utilisateur non authentifié', 401);
    }
    const subSchoolId = await resolveSubSchoolId(req);
    const data = await this.service.resolveExamsForParent(req.user.id, subSchoolId);
    respond(res, data);
  });

  create = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const body = req.body as CreateExamInput;
    await assertInCampus(subSchoolId, { ...body, examId: body.retakeOfExamId });
    const data = await this.service.create({
      ...body,
      subSchoolId,
      createdBy: req.user!.id,
    });
    respond(res, data, 201);
  });

  update = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const body = req.body as UpdateExamInput;
    await assertInCampus(subSchoolId, { ...body, examId: body.retakeOfExamId });
    const data = await this.service.update(req.params.id, subSchoolId, body);
    respond(res, data);
  });

  remove = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    await this.service.delete(req.params.id, subSchoolId);
    res.status(204).send();
  });
}

export class ExamSheetController {
  private readonly service = new ExamSheetService();

  private who = async (req: Request) => ({
    userId: req.user!.id,
    role: req.user!.role,
    subSchoolId: await resolveSubSchoolId(req),
  });

  roster = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    respond(res, await this.service.roster(req.params.id, await this.who(req)));
  });

  pdf = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const { bytes, filename } = await this.service.pdf(
      req.params.id,
      await this.who(req),
      String(req.query.locale ?? 'fr'),
    );
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Length': String(bytes.length),
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    });
    res.status(200).end(bytes);
  });

  read = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const { code, text } = req.body as { code: string; text: string };
    respond(res, await this.service.read(req.params.id, await this.who(req), code, text));
  });
}

export class ExamResultsController {
  private readonly service = new ExamResultsService();

  getByExam = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const data = await this.service.findByExam(req.params.examId, subSchoolId);
    respond(res, data);
  });

  getByStudent = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const data = await this.service.findByStudent(req.params.studentId, subSchoolId);
    respond(res, data);
  });

  bulkUpsert = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const data = await this.service.bulkUpsert(
      req.body as BulkUpsertExamResultsInput,
      subSchoolId,
      req.user!.id,
      req.user!.role,
      correctionOf(req),
    );
    respond(res, data);
  });
}
