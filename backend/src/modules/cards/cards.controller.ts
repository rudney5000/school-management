import type { Request, Response } from 'express';
import { asyncHandler } from '@/shared/utils/async-handler';
import { respond } from '@/shared/utils/respond';
import { resolveSubSchoolId } from '@/shared/utils/resolvers/subSchoolId/subSchool.resolver';
import { CardsService } from './cards.service';
import type { IssueCardsDto } from './cards.schema';

export class CardsController {
  private readonly service = new CardsService();

  classCards = asyncHandler(async (req: Request, res: Response) => {
    respond(res, await this.service.classCards(req.params.classId!, await resolveSubSchoolId(req)));
  });

  issue = asyncHandler(async (req: Request, res: Response) => {
    const { studentIds } = req.body as IssueCardsDto;
    respond(res, await this.service.issue(studentIds, await resolveSubSchoolId(req), req.user!.id));
  });

  revoke = asyncHandler(async (req: Request, res: Response) => {
    await this.service.revoke(req.params.id!, await resolveSubSchoolId(req));
    res.status(204).send();
  });

  /** Public: what the QR code of a card opens. */
  verify = asyncHandler(async (req: Request, res: Response) => {
    respond(res, await this.service.verify(req.params.id!));
  });
}
