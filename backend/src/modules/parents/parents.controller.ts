import type { Request, Response } from 'express';
import { asyncHandler } from '@/shared/utils/async-handler';
import { respond } from '@/shared/utils/respond';
import type { CreateParentDto, UpdateParentDto } from '@/modules/parents/parents.schema';
import { ParentsService } from '@/modules/parents/parents.service';
import {
  assertSubSchoolAllowed,
  resolveSubSchoolId,
} from '@/shared/utils/resolvers/subSchoolId/subSchool.resolver';

import { assertInCampus } from '@/shared/utils/campus-ownership';

export class ParentsController {
  private readonly service = new ParentsService();

  getAll = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const data = await this.service.findAll(subSchoolId);
    respond(res, data);
  });

  getById = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const data = await this.service.findById(req.params.id, subSchoolId);
    respond(res, data);
  });

  create = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const body = req.body as CreateParentDto;
    await assertSubSchoolAllowed(req, body.subSchoolId);
    await assertInCampus(body.subSchoolId, { studentIds: body.studentIds });
    const data = await this.service.create(body);
    respond(res, data, 201);
  });

  update = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const body = req.body as UpdateParentDto;
    await assertInCampus(subSchoolId, { studentIds: body.studentIds });
    const data = await this.service.update(req.params.id, subSchoolId, body);
    respond(res, data);
  });

  remove = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    await this.service.remove(req.params.id, subSchoolId);
    res.status(204).send();
  });
}
