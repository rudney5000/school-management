import { Router } from 'express';
import { authenticate } from '@/middleware/authenticate';
import { authorize } from '@/middleware/authorize';
import { cloudOnlyWrites } from '@/middleware/cloud-only';
import { asyncHandler } from '@/shared/utils/async-handler';
import { respond } from '@/shared/utils/respond';
import { validate } from '@/shared/utils/validate';
import { resolveSubSchoolId } from '@/shared/utils/resolvers/subSchoolId/subSchool.resolver';
import {
  accountParamsSchema,
  campusQuerySchema,
  changeRoleSchema,
  createStaffAccountSchema,
} from './staff-accounts.schema';
import { StaffAccountsService } from './staff-accounts.service';

const router = Router();
const service = new StaffAccountsService();

/** The direction hands out the accounts of its staff. The secretary does not: it would hand out its own. */
router.use(authenticate, authorize('super_admin', 'admin', 'director'));

router.get(
  '/',
  validate({ query: campusQuerySchema }),
  asyncHandler(async (req, res) => {
    respond(res, await service.list(await resolveSubSchoolId(req)));
  }),
);

router.post(
  '/',
  cloudOnlyWrites,
  validate({ query: campusQuerySchema, body: createStaffAccountSchema }),
  asyncHandler(async (req, res) => {
    const result = await service.create(await resolveSubSchoolId(req), req.body, req.user!);
    respond(res, result, 201);
  }),
);

router.post(
  '/:userId/code',
  cloudOnlyWrites,
  validate({ params: accountParamsSchema, query: campusQuerySchema }),
  asyncHandler(async (req, res) => {
    respond(
      res,
      await service.newCode(await resolveSubSchoolId(req), req.params.userId!, req.user!),
    );
  }),
);

router.patch(
  '/:userId',
  cloudOnlyWrites,
  validate({ params: accountParamsSchema, query: campusQuerySchema, body: changeRoleSchema }),
  asyncHandler(async (req, res) => {
    await service.changeRole(
      await resolveSubSchoolId(req),
      req.params.userId!,
      req.body.role,
      req.user!,
    );
    res.status(204).send();
  }),
);

router.post(
  '/:userId/deactivate',
  cloudOnlyWrites,
  validate({ params: accountParamsSchema, query: campusQuerySchema }),
  asyncHandler(async (req, res) => {
    await service.setActive(await resolveSubSchoolId(req), req.params.userId!, false, req.user!);
    res.status(204).send();
  }),
);

router.post(
  '/:userId/activate',
  cloudOnlyWrites,
  validate({ params: accountParamsSchema, query: campusQuerySchema }),
  asyncHandler(async (req, res) => {
    await service.setActive(await resolveSubSchoolId(req), req.params.userId!, true, req.user!);
    res.status(204).send();
  }),
);

export { router as staffAccountsRouter };
