import type { Request, Response } from 'express';
import { asyncHandler } from '@/shared/utils/async-handler';
import { respond } from '@/shared/utils/respond';
import { resolveSubSchoolId } from '@/shared/utils/resolvers/subSchoolId/subSchool.resolver';
import { PayrollService } from './payroll.service';
import type { PayPayrollDto, UpdatePayrollDto } from './payroll.schema';

export class PayrollController {
  private readonly service = new PayrollService();

  list = asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    const { month, currencyId } = req.query as { month: string; currencyId?: string };
    respond(res, await this.service.list(subSchoolId, month, currencyId));
  });

  generate = asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    respond(
      res,
      await this.service.generate(subSchoolId, (req.body as { month: string }).month),
      201,
    );
  });

  update = asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    respond(
      res,
      await this.service.update(req.params.id!, subSchoolId, req.body as UpdatePayrollDto),
    );
  });

  pay = asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    respond(
      res,
      await this.service.pay(req.params.id!, subSchoolId, req.user!.id, req.body as PayPayrollDto),
    );
  });

  cancel = asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    const { reason } = req.body as { reason: string };
    respond(res, await this.service.cancel(req.params.id!, subSchoolId, req.user!.id, reason));
  });
}
