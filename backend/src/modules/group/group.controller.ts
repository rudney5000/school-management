import type { Request, Response } from 'express';
import { asyncHandler } from '@/shared/utils/async-handler';
import { respond } from '@/shared/utils/respond';
import { AppError } from '@/shared/errors/app-error';
import { exportLocaleOf, XLSX_MIME } from '@/modules/statistics/enrollment-export';
import { groupWorkbook } from './group-export';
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

  overviewExport = asyncHandler(async (req: Request, res: Response) => {
    const schoolId = req.user!.schoolId;
    if (!schoolId) throw new AppError('FORBIDDEN', 'Accès refusé', 403);
    const { year, locale } = req.query as { year?: string; locale?: string };
    const overview = await this.service.overview(schoolId, year);
    const bytes = await groupWorkbook(overview, exportLocaleOf(locale));
    res.set({
      'Content-Type': XLSX_MIME,
      'Content-Length': String(bytes.length),
      'Content-Disposition': `attachment; filename="groupe-${overview.schoolYear}.xlsx"`,
      'Cache-Control': 'no-store',
    });
    res.status(200).end(bytes);
  });
}
