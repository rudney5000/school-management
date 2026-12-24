import type { Request, Response } from 'express';
import { asyncHandler } from '@/shared/utils/async-handler';
import { respond } from '@/shared/utils/respond';
import { resolveSubSchoolId } from '@/shared/utils/resolvers/subSchoolId/subSchool.resolver';
import { AnnouncementsService } from './announcements.service';
import type { CreateAnnouncementDto } from './announcements.schema';

export class AnnouncementsController {
  private readonly service = new AnnouncementsService();

  create = asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    respond(
      res,
      await this.service.create(req.user!, subSchoolId, req.body as CreateAnnouncementDto),
      201,
    );
  });

  audiences = asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    respond(res, await this.service.audiences(req.user!, subSchoolId));
  });

  list = asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    respond(res, await this.service.list(req.user!, subSchoolId));
  });

  remove = asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    await this.service.remove(req.user!, subSchoolId, req.params.id!);
    res.status(204).send();
  });
}
