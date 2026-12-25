import type { Request, Response } from 'express';
import { asyncHandler } from '@/shared/utils/async-handler';
import { respond } from '@/shared/utils/respond';
import { resolveSubSchoolId } from '@/shared/utils/resolvers/subSchoolId/subSchool.resolver';
import { FeesService } from './fees.service';
import type { CollectPaymentDto, CreateFeeItemDto, UpdateFeeItemDto } from './fees.schema';

export class FeesController {
  private readonly service = new FeesService();

  classSummary = asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    const { month, currencyId } = req.query as { month?: string; currencyId?: string };
    respond(
      res,
      await this.service.classSummary(req.params.classId!, subSchoolId, month, currencyId),
    );
  });

  createItem = asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    const item = await this.service.createItem(
      req.params.classId!,
      subSchoolId,
      req.body as CreateFeeItemDto,
    );
    respond(res, item, 201);
  });

  updateItem = asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    respond(
      res,
      await this.service.updateItem(req.params.id!, subSchoolId, req.body as UpdateFeeItemDto),
    );
  });

  removeItem = asyncHandler(async (req: Request, res: Response) => {
    await this.service.removeItem(req.params.id!, await resolveSubSchoolId(req));
    res.status(204).send();
  });

  search = asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    const { q } = req.query as { q?: string };
    respond(res, await this.service.searchStudents(q ?? '', subSchoolId));
  });

  studentAccount = asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    const { currencyId } = req.query as { currencyId?: string };
    respond(res, await this.service.studentAccount(req.params.studentId!, subSchoolId, currencyId));
  });

  collect = asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    const result = await this.service.collect(
      req.params.studentId!,
      subSchoolId,
      req.user!.id,
      req.body as CollectPaymentDto,
    );
    respond(res, result, 201);
  });

  cancelPayment = asyncHandler(async (req: Request, res: Response) => {
    await this.service.cancelReceipt(req.params.id!, await resolveSubSchoolId(req));
    res.status(204).send();
  });
}
