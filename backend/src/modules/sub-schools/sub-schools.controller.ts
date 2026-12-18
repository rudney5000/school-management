import type { Request, Response } from 'express';
import { asyncHandler } from '@/shared/utils/async-handler';
import { respond } from '@/shared/utils/respond';
import type {
  CreateSubSchoolDto,
  SetThemeDto,
  UpdateSubSchoolDto,
} from '@/modules/sub-schools/sub-schools.schema';
import { SubSchoolsService } from '@/modules/sub-schools/sub-schools.service';
import { AppError } from '@/shared/errors/app-error';
import {
  assertSubSchoolAllowed,
  resolveSchoolId,
} from '@/shared/utils/resolvers/subSchoolId/subSchool.resolver';

export class SubSchoolsController {
  private readonly service = new SubSchoolsService();

  getAll = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const schoolId = resolveSchoolId(req);
    const data = await this.service.findAll(schoolId);
    respond(res, data);
  });

  getById = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const schoolId = resolveSchoolId(req);
    const data = await this.service.findById(req.params.id, schoolId);
    respond(res, data);
  });

  create = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const input = req.body as CreateSubSchoolDto;
    const schoolId = resolveSchoolId(req);

    if (input.schoolId !== schoolId) {
      throw new AppError('FORBIDDEN', 'Accès refusé à cette école', 403);
    }

    const data = await this.service.create(input);
    respond(res, data, 201);
  });

  update = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const schoolId = resolveSchoolId(req);
    const data = await this.service.update(req.params.id, schoolId, req.body as UpdateSubSchoolDto);
    respond(res, data);
  });

  /** The colour of a campus: its director may set it, which `PATCH` does not allow them. */
  setTheme = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    await assertSubSchoolAllowed(req, req.params.id);
    const { color } = req.body as SetThemeDto;
    const data = await this.service.setThemeColor(req.params.id, color);
    respond(res, data);
  });

  /**
   * The picture of a campus's logo. Public on purpose, like the name of the school: an <img> cannot
   * send a token, and the address is the campus's own random id. The version in the query makes it
   * safe to keep for good.
   */
  getLogo = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const logo = await this.service.findLogo(req.params.id);
    if (!logo) {
      throw new AppError('NOT_FOUND', "Cette école n'a pas de logo", 404);
    }
    res.set({
      'Content-Type': logo.mime,
      // The site and the API are not always on one origin; helmet's default would block the image.
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'Cache-Control': req.query.v ? 'public, max-age=31536000, immutable' : 'public, max-age=300',
    });
    res.send(logo.data);
  });

  /** Replaces the logo: the body is the picture itself, as PNG, JPEG or WebP. */
  setLogo = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    await assertSubSchoolAllowed(req, req.params.id);
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      throw new AppError('BAD_REQUEST', 'Envoyez le logo en image PNG, JPEG ou WebP', 415);
    }
    const data = await this.service.setLogo(req.params.id, req.body);
    respond(res, data);
  });

  removeLogo = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    await assertSubSchoolAllowed(req, req.params.id);
    const data = await this.service.removeLogo(req.params.id);
    respond(res, data);
  });

  remove = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const schoolId = resolveSchoolId(req);
    await this.service.remove(req.params.id, schoolId);
    res.status(204).send();
  });
}
