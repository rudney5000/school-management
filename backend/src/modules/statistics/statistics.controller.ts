import type { Request, Response } from 'express';
import { asyncHandler } from '@/shared/utils/async-handler';
import { respond } from '@/shared/utils/respond';
import { resolveSubSchoolId } from '@/shared/utils/resolvers/subSchoolId/subSchool.resolver';
import { StatisticsService } from './statistics.service';

export class StatisticsController {
  private readonly service = new StatisticsService();

  enrollment = asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    const { year } = req.query as { year?: string };
    respond(res, await this.service.enrollment(subSchoolId, year));
  });
}
