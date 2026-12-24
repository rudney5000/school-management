import type { Request, Response } from 'express';
import { asyncHandler } from '@/shared/utils/async-handler';
import { respond } from '@/shared/utils/respond';
import type { CreateScheduleDto, UpdateScheduleDto } from '@/modules/schedules/schedules.schema';
import { SchedulesService } from '@/modules/schedules/schedules.service';
import { assertInCampus } from '@/shared/utils/campus-ownership';
import { AppError } from '@/shared/errors/app-error';
import { readableClassIds } from '@/shared/utils/resolvers/readable-students';
import {
  assertSubSchoolAllowed,
  resolveSubSchoolId,
} from '@/shared/utils/resolvers/subSchoolId/subSchool.resolver';

export class SchedulesController {
  private readonly service = new SchedulesService();

  getAll = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const data = await this.service.findAll(subSchoolId, await readableClassIds(req.user!));
    respond(res, data);
  });

  getMyChildrenSchedules = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      throw new AppError('UNAUTHORIZED', 'Utilisateur non authentifié', 401);
    }
    const subSchoolId = await resolveSubSchoolId(req);
    const data = await this.service.resolveSchedulesForParent(req.user.id, subSchoolId);
    respond(res, data);
  });

  getById = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const data = await this.service.findById(req.params.id, subSchoolId);
    const onlyClassIds = await readableClassIds(req.user!);
    if (onlyClassIds && !onlyClassIds.includes(data.classId)) {
      throw new AppError('FORBIDDEN', "Vous n'avez pas accès à cet emploi du temps", 403);
    }
    respond(res, data);
  });

  create = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const body = req.body as CreateScheduleDto;
    await assertSubSchoolAllowed(req, body.subSchoolId);
    await assertInCampus(body.subSchoolId, body);
    const data = await this.service.create(body);
    respond(res, data, 201);
  });

  update = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const body = req.body as UpdateScheduleDto;
    await assertInCampus(subSchoolId, body);
    const data = await this.service.update(req.params.id, subSchoolId, body);
    respond(res, data);
  });

  remove = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    await this.service.remove(req.params.id, subSchoolId);
    res.status(204).send();
  });
}
