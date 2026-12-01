import type { Request, Response } from 'express';
import { asyncHandler } from '@/shared/utils/async-handler';
import { respond } from '@/shared/utils/respond';
import { AcademicPeriodsService } from './academic-periods.service';
import { PeriodClosingService } from './period-closing.service';
import type {
  CreateAcademicPeriodInput,
  UpdateAcademicPeriodInput,
} from './academic-periods.schema';
import { resolveSubSchoolId } from '@/shared/utils/resolvers/subSchoolId/subSchool.resolver';

export class AcademicPeriodsController {
  private readonly service = new AcademicPeriodsService();
  private readonly closing = new PeriodClosingService();

  private actorOf = (req: Request) => ({
    id: req.user!.id,
    label: req.user!.email ?? req.user!.username ?? req.user!.phone ?? req.user!.role,
  });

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
    const subSchoolId = await resolveSubSchoolId(req);
    const data = await this.service.create({
      ...(req.body as CreateAcademicPeriodInput),
      subSchoolId,
    });
    respond(res, data, 201);
  });

  update = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const data = await this.service.update(
      req.params.id,
      subSchoolId,
      req.body as UpdateAcademicPeriodInput,
    );
    respond(res, data);
  });

  remove = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    await this.service.delete(req.params.id, subSchoolId);
    res.status(204).send();
  });

  /** A period's grades become the base of the official report cards (ADR-010 D5). */
  close = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const { reason } = req.body as { reason?: string };
    respond(res, await this.closing.close(req.params.id, subSchoolId, this.actorOf(req), reason));
  });

  reopen = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const { reason } = req.body as { reason: string };
    respond(res, await this.closing.reopen(req.params.id, subSchoolId, this.actorOf(req), reason));
  });

  events = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    respond(res, await this.closing.events(await resolveSubSchoolId(req)));
  });
}
