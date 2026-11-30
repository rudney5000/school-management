import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { authenticate } from '@/middleware/authenticate';
import { authorize } from '@/middleware/authorize';
import { asyncHandler } from '@/shared/utils/async-handler';
import { respond } from '@/shared/utils/respond';
import { resolveSubSchoolId } from '@/shared/utils/resolvers/subSchoolId/subSchool.resolver';
import { validate } from '@/shared/utils/validate';
import { DataHistoryService } from './data-history.service';

const service = new DataHistoryService();
const router = Router();

const query = z.object({
  subSchoolId: z.string().uuid().optional(),
  page: z.coerce.number().int().positive().default(1),
});

/** The director reads it too: what holds them answerable is not hidden from them. */
router.get(
  '/',
  authenticate,
  authorize('super_admin', 'admin', 'director'),
  validate({ query }),
  asyncHandler(async (req: Request, res: Response) => {
    const { page } = query.parse(req.query);
    respond(res, await service.list(await resolveSubSchoolId(req), page));
  }),
);

export { router as dataHistoryRouter };
