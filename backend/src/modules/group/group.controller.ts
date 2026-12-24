import type { Request, Response } from 'express';
import { asyncHandler } from '@/shared/utils/async-handler';
import { respond } from '@/shared/utils/respond';
import { AppError } from '@/shared/errors/app-error';
import { GroupService } from './group.service';

export class GroupController {
  private readonly service = new GroupService();

  overview = asyncHandler(async (req: Request, res: Response) => {
    // The group is the school of the token, never one named in the request.
    const schoolId = req.user!.schoolId;
    if (!schoolId) throw new AppError('FORBIDDEN', 'Accès refusé', 403);
    const { year } = req.query as { year?: string };
    respond(res, await this.service.overview(schoolId, year));
  });
}
