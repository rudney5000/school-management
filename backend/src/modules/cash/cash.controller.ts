import type { Request, Response } from 'express';
import { asyncHandler } from '@/shared/utils/async-handler';
import { respond } from '@/shared/utils/respond';
import { resolveSubSchoolId } from '@/shared/utils/resolvers/subSchoolId/subSchool.resolver';
import { XLSX_MIME } from '@/modules/statistics/enrollment-export';
import type { ExportLocale } from '@/modules/statistics/enrollment-export';
import { journalWorkbook } from './cash-export';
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

  journalExport = asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    const { from, to, currencyId, locale } = req.query as unknown as JournalQuery & {
      locale: ExportLocale;
    };
    const [journal, expenses] = await Promise.all([
      this.service.journal(subSchoolId, { from, to, currencyId }),
      this.service.listExpenses(subSchoolId, { from, to, currencyId }),
    ]);
    const bytes = await journalWorkbook(journal, expenses, locale);
    res.set({
      'Content-Type': XLSX_MIME,
      'Content-Length': String(bytes.length),
      'Content-Disposition': `attachment; filename="caisse-${from}_${to}.xlsx"`,
      'Cache-Control': 'no-store',
    });
    res.status(200).end(bytes);
  });
}
