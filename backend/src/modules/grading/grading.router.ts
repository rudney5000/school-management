import { Router, type Request } from 'express';
import { z } from 'zod';
import { authenticate } from '@/middleware/authenticate';
import { authorize } from '@/middleware/authorize';
import { cloudOnlyWrites } from '@/middleware/cloud-only';
import { AppError } from '@/shared/errors/app-error';
import { asyncHandler } from '@/shared/utils/async-handler';
import { respond } from '@/shared/utils/respond';
import { assertSubSchoolAllowed } from '@/shared/utils/resolvers/subSchoolId/subSchool.resolver';
import { validate } from '@/shared/utils/validate';
import { PRESETS, scaleSchema } from './grading';
import { GradingService, gradingScaleOf } from './grading.service';

const querySchema = z.object({ subSchoolId: z.string().uuid() });
const saveSchema = z.object({
  scope: z.enum(['group', 'sub_school']),
  /** null: give up this scale and follow the one above. */
  settings: scaleSchema.nullable(),
});

const router = Router();
const service = new GradingService();

/** A director decides for their own school only; the platform decides for any. */
function rightsOf(req: Request, subSchoolId: string) {
  const user = req.user!;
  const platform = user.role === 'super_admin';
  return {
    subSchool: platform || (user.role === 'director' && user.subSchoolId === subSchoolId),
    group: platform,
  };
}

async function requested(req: Request): Promise<string> {
  const { subSchoolId } = req.query as z.infer<typeof querySchema>;
  await assertSubSchoolAllowed(req, subSchoolId);
  return subSchoolId;
}

const overview = async (req: Request, subSchoolId: string) => ({
  ...(await service.overview(subSchoolId)),
  canEdit: rightsOf(req, subSchoolId),
  presets: PRESETS,
});

router.get(
  '/',
  authenticate,
  authorize('super_admin', 'admin', 'director', 'secretary', 'teacher'),
  validate({ query: querySchema }),
  asyncHandler(async (req, res) => {
    respond(res, await overview(req, await requested(req)));
  }),
);

/** The scale in force, for whoever sees results: families included, without its history. */
router.get(
  '/scale',
  authenticate,
  validate({ query: querySchema }),
  asyncHandler(async (req, res) => {
    respond(res, await gradingScaleOf(await requested(req)));
  }),
);

router.put(
  '/',
  authenticate,
  authorize('super_admin', 'director'),
  cloudOnlyWrites,
  validate({ query: querySchema, body: saveSchema }),
  asyncHandler(async (req, res) => {
    const subSchoolId = await requested(req);
    const { scope, settings } = req.body as z.infer<typeof saveSchema>;
    const rights = rightsOf(req, subSchoolId);
    if (!(scope === 'group' ? rights.group : rights.subSchool)) {
      throw new AppError('FORBIDDEN', 'Vous ne pouvez pas modifier ce barème', 403);
    }
    await service.save(subSchoolId, req.user!.id, scope, settings);
    respond(res, await overview(req, subSchoolId));
  }),
);

export { router as gradingRouter };
