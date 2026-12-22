import type { Request, Response } from 'express';
import { z } from 'zod';
import { asyncHandler } from '@/shared/utils/async-handler';
import { respond } from '@/shared/utils/respond';
import { AppError } from '@/shared/errors/app-error';
import { resolveSubSchoolId } from '@/shared/utils/resolvers/subSchoolId/subSchool.resolver';
import { AccountPhotoService, type PersonKind } from './account-photo.service';

/** The campus is the one of the person signed in unless the query names another. */
export const photoQuerySchema = z.object({ subSchoolId: z.string().uuid().optional() });

const NO_PICTURE = 'Envoyez une image JPEG, PNG ou WebP';

/** Read, set and remove the photo of a teacher or a parent, through the campus they belong to. */
export function personPhotoHandlers(kind: PersonKind) {
  const photos = new AccountPhotoService();

  const target = async (req: Request) => {
    await photos.assertPerson(kind, req.params.id, await resolveSubSchoolId(req));
    return photos.accountOf(kind, req.params.id);
  };

  return {
    get: asyncHandler(async (req: Request, res: Response): Promise<void> => {
      // A parent sees their own photo, not the other parents'.
      if (kind === 'parent' && req.user!.role === 'parent') {
        if ((await photos.parentOf(req.user!.id)) !== req.params.id) {
          throw new AppError('FORBIDDEN', "Accès refusé à la photo d'un autre parent", 403);
        }
      }
      const photo = await photos.dataUrlOf(await target(req));
      if (!photo) throw new AppError('NOT_FOUND', 'Photo introuvable', 404);
      res.setHeader('Cache-Control', 'private, max-age=300');
      respond(res, { photo });
    }),

    set: asyncHandler(async (req: Request, res: Response): Promise<void> => {
      const userId = await target(req);
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        throw new AppError('BAD_REQUEST', NO_PICTURE, 400);
      }
      await photos.set(userId, req.body);
      respond(res, { hasPhoto: true });
    }),

    remove: asyncHandler(async (req: Request, res: Response): Promise<void> => {
      await photos.remove(await target(req));
      res.status(204).send();
    }),
  };
}

/** The photo of the person signed in: whatever their role, it is theirs to set. */
export function ownPhotoHandlers() {
  const photos = new AccountPhotoService();
  return {
    get: asyncHandler(async (req: Request, res: Response): Promise<void> => {
      res.setHeader('Cache-Control', 'private, no-cache');
      respond(res, { photo: await photos.mine(req.user!.id) });
    }),

    set: asyncHandler(async (req: Request, res: Response): Promise<void> => {
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        throw new AppError('BAD_REQUEST', NO_PICTURE, 400);
      }
      await photos.setMine(req.user!.id, req.body);
      respond(res, { hasPhoto: true });
    }),

    remove: asyncHandler(async (req: Request, res: Response): Promise<void> => {
      await photos.removeMine(req.user!.id);
      res.status(204).send();
    }),
  };
}
