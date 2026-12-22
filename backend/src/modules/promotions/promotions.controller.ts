import type { Request, Response } from 'express';
import { asyncHandler } from '@/shared/utils/async-handler';
import { respond } from '@/shared/utils/respond';
import { resolveSubSchoolId } from '@/shared/utils/resolvers/subSchoolId/subSchool.resolver';
import { PromotionsService } from './promotions.service';
import type { PromoteDto, RosterQuery } from './promotions.schema';

export class PromotionsController {
  private readonly service = new PromotionsService();

  roster = asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    const { classId, year } = req.query as unknown as RosterQuery;
    respond(res, await this.service.roster(subSchoolId, classId, year));
  });

  promote = asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    respond(res, await this.service.promote(subSchoolId, req.body as PromoteDto), 201);
  });
}
