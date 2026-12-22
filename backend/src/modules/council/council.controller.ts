import type { Request, Response } from 'express';
import { asyncHandler } from '@/shared/utils/async-handler';
import { respond } from '@/shared/utils/respond';
import { resolveSubSchoolId } from '@/shared/utils/resolvers/subSchoolId/subSchool.resolver';
import { CouncilService } from './council.service';
import type { FillDecisionDto, SetDecisionDto } from './council.schema';

export class CouncilController {
  private readonly service = new CouncilService();

  ofClass = asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    respond(
      res,
      await this.service.ofClass(req.params.periodId!, req.params.classId!, subSchoolId),
    );
  });

  set = asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    const row = await this.service.set(
      req.params.periodId!,
      req.params.studentId!,
      subSchoolId,
      req.user!.id,
      req.body as SetDecisionDto,
    );
    respond(res, row);
  });

  fill = asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    respond(
      res,
      await this.service.fill(
        req.params.periodId!,
        req.params.classId!,
        subSchoolId,
        req.user!.id,
        req.body as FillDecisionDto,
      ),
    );
  });
}
