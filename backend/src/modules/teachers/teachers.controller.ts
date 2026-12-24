import type { Request, Response } from 'express';
import { asyncHandler } from '@/shared/utils/async-handler';
import { respond } from '@/shared/utils/respond';
import type {
  AssignTeacherDto,
  CreateTeacherWithAssignmentDto,
  UpdateAssignmentDto,
  UpdateTeacherDto,
} from '@/modules/teachers/teachers.schema';
import { TeachersService } from '@/modules/teachers/teachers.service';
import {
  assertSubSchoolAllowed,
  resolveSubSchoolId,
} from '@/shared/utils/resolvers/subSchoolId/subSchool.resolver';
import { salaryFor } from '@/shared/utils/salary-visibility';

export class TeachersController {
  private readonly service = new TeachersService();

  getAll = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const data = await this.service.findAll(subSchoolId);
    respond(
      res,
      data.map((record) => salaryFor(req.user?.role, record)),
    );
  });

  getById = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const data = await this.service.findById(req.params.id, subSchoolId);
    respond(res, salaryFor(req.user?.role, data));
  });

  create = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const body = req.body as CreateTeacherWithAssignmentDto;
    await assertSubSchoolAllowed(req, body.subSchoolId);
    const data = await this.service.create(body);
    respond(res, data, 201);
  });

  update = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const data = await this.service.update(
      req.params.id,
      subSchoolId,
      req.body as UpdateTeacherDto,
    );
    respond(res, data);
  });

  assign = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const body = req.body as AssignTeacherDto;
    await assertSubSchoolAllowed(req, body.subSchoolId);
    await this.service.assertWorksInSchoolOf(req.params.id, body.subSchoolId);
    const data = await this.service.assignToSchool(req.params.id, body);
    respond(res, data, 201);
  });

  updateAssignment = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const data = await this.service.updateAssignment(
      req.params.id,
      subSchoolId,
      req.body as UpdateAssignmentDto,
    );
    respond(res, data);
  });

  remove = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    await this.service.remove(req.params.id, subSchoolId);
    res.status(204).send();
  });

  getDossierStatus = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const data = await this.service.getDossierStatus(req.params.id, subSchoolId);
    respond(res, data);
  });
}
