import type { Request, Response } from 'express';
import { asyncHandler } from '@/shared/utils/async-handler';
import { respond } from '@/shared/utils/respond';
import { resolveSubSchoolId } from '@/shared/utils/resolvers/subSchoolId/subSchool.resolver';
import { attendanceWorkbook } from './attendance-export';
import { feesWorkbook } from './fees-export';
import { teachersWorkbook } from './teachers-export';
import { resultsWorkbook } from './results-export';
import { enrollmentWorkbook, exportLocaleOf, XLSX_MIME } from './enrollment-export';
import { StatisticsService } from './statistics.service';

export class StatisticsController {
  private readonly service = new StatisticsService();

  enrollment = asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    const { year } = req.query as { year?: string };
    respond(res, await this.service.enrollment(subSchoolId, year));
  });

  attendance = asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    const { year } = req.query as { year?: string };
    respond(res, await this.service.attendance(subSchoolId, year));
  });

  results = asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    const { year } = req.query as { year?: string };
    respond(res, await this.service.results(subSchoolId, year));
  });

  fees = asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    const { year, currencyId } = req.query as { year?: string; currencyId?: string };
    respond(res, await this.service.fees(subSchoolId, year, currencyId));
  });

  teachers = asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    const { year } = req.query as { year?: string };
    respond(res, await this.service.teachers(subSchoolId, year));
  });

  enrollmentExport = asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    const { year, locale } = req.query as { year?: string; locale?: string };
    const stats = await this.service.enrollment(subSchoolId, year);
    const bytes = await enrollmentWorkbook(stats, exportLocaleOf(locale));
    res.set({
      'Content-Type': XLSX_MIME,
      'Content-Length': String(bytes.length),
      'Content-Disposition': `attachment; filename="effectifs-${stats.schoolYear}.xlsx"`,
      'Cache-Control': 'no-store',
    });
    res.status(200).end(bytes);
  });

  attendanceExport = asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    const { year, locale } = req.query as { year?: string; locale?: string };
    const stats = await this.service.attendance(subSchoolId, year);
    const bytes = await attendanceWorkbook(stats, exportLocaleOf(locale));
    res.set({
      'Content-Type': XLSX_MIME,
      'Content-Length': String(bytes.length),
      'Content-Disposition': `attachment; filename="presences-${stats.schoolYear}.xlsx"`,
      'Cache-Control': 'no-store',
    });
    res.status(200).end(bytes);
  });

  feesExport = asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    const { year, locale, currencyId } = req.query as {
      year?: string;
      locale?: string;
      currencyId?: string;
    };
    const stats = await this.service.fees(subSchoolId, year, currencyId);
    const bytes = await feesWorkbook(stats, exportLocaleOf(locale));
    res.set({
      'Content-Type': XLSX_MIME,
      'Content-Length': String(bytes.length),
      'Content-Disposition': `attachment; filename="frais-${stats.schoolYear}.xlsx"`,
      'Cache-Control': 'no-store',
    });
    res.status(200).end(bytes);
  });

  teachersExport = asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    const { year, locale } = req.query as { year?: string; locale?: string };
    const stats = await this.service.teachers(subSchoolId, year);
    const bytes = await teachersWorkbook(stats, exportLocaleOf(locale));
    res.set({
      'Content-Type': XLSX_MIME,
      'Content-Length': String(bytes.length),
      'Content-Disposition': `attachment; filename="enseignants-${stats.schoolYear}.xlsx"`,
      'Cache-Control': 'no-store',
    });
    res.status(200).end(bytes);
  });

  resultsExport = asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    const { year, locale } = req.query as { year?: string; locale?: string };
    const stats = await this.service.results(subSchoolId, year);
    const bytes = await resultsWorkbook(stats, exportLocaleOf(locale));
    res.set({
      'Content-Type': XLSX_MIME,
      'Content-Length': String(bytes.length),
      'Content-Disposition': `attachment; filename="resultats-${stats.schoolYear}.xlsx"`,
      'Cache-Control': 'no-store',
    });
    res.status(200).end(bytes);
  });
}
