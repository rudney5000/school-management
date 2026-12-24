import type { Request, Response } from 'express';
import { asyncHandler } from '@/shared/utils/async-handler';
import { respond } from '@/shared/utils/respond';
import { resolveSubSchoolId } from '@/shared/utils/resolvers/subSchoolId/subSchool.resolver';
import { CashService } from './cash.service';
import type { CreateExpenseDto, ExpenseQuery, JournalQuery } from './cash.schema';

export class CashController {
  private readonly service = new CashService();

  createExpense = asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    respond(
      res,
      await this.service.createExpense(subSchoolId, req.user!.id, req.body as CreateExpenseDto),
      201,
    );
  });

  listExpenses = asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    respond(
      res,
      await this.service.listExpenses(subSchoolId, req.query as unknown as ExpenseQuery),
    );
  });

  voidExpense = asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    const { reason } = req.body as { reason: string };
    respond(res, await this.service.voidExpense(req.params.id!, subSchoolId, req.user!.id, reason));
  });

  journal = asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    respond(res, await this.service.journal(subSchoolId, req.query as unknown as JournalQuery));
  });
}
