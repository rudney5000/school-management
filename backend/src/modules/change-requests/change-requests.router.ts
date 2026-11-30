import { Router, type Request, type Response } from 'express';
import { authenticate } from '@/middleware/authenticate';
import { authorize } from '@/middleware/authorize';
import { asyncHandler } from '@/shared/utils/async-handler';
import { respond } from '@/shared/utils/respond';
import { resolveSubSchoolId } from '@/shared/utils/resolvers/subSchoolId/subSchool.resolver';
import { validate } from '@/shared/utils/validate';
import {
  changeRequestParamsSchema,
  changeRequestsQuerySchema,
  changeTargetsQuerySchema,
  createChangeRequestSchema,
  decideChangeRequestSchema,
  type CreateChangeRequestInput,
  type DecideChangeRequestInput,
} from './change-requests.schema';
import { ChangeRequestsService, type Actor } from './change-requests.service';

const service = new ChangeRequestsService();
const router = Router();

/** Who may change a campus's data from outside the school (ADR-010 D3). */
const REQUESTERS = ['super_admin', 'admin', 'director'] as const;

const actorOf = (req: Request): Actor => {
  const user = req.user!;
  return {
    id: user.id,
    label: user.email ?? user.username ?? user.phone ?? user.role,
    role: user.role,
  };
};

router.get(
  '/',
  authenticate,
  authorize(...REQUESTERS),
  validate({ query: changeRequestsQuerySchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const { status } = changeRequestsQuerySchema.parse(req.query);
    respond(res, await service.list(await resolveSubSchoolId(req), status));
  }),
);

/** Whether this campus's changes are asked, here, or made directly. */
router.get(
  '/context',
  authenticate,
  authorize(...REQUESTERS),
  validate({ query: changeRequestsQuerySchema }),
  asyncHandler(async (req: Request, res: Response) => {
    respond(res, await service.context(await resolveSubSchoolId(req)));
  }),
);

router.get(
  '/targets',
  authenticate,
  authorize(...REQUESTERS),
  validate({ query: changeTargetsQuerySchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const { tableName, studentId } = changeTargetsQuerySchema.parse(req.query);
    respond(res, await service.targets(await resolveSubSchoolId(req), tableName, studentId));
  }),
);

router.post(
  '/',
  authenticate,
  authorize(...REQUESTERS),
  validate({ query: changeRequestsQuerySchema, body: createChangeRequestSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    const input = req.body as CreateChangeRequestInput;
    respond(res, await service.create(subSchoolId, input, actorOf(req)), 201);
  }),
);

/** A conflict is the director's to settle (ADR-010 D3). */
router.post(
  '/:id/decision',
  authenticate,
  authorize('director'),
  validate({
    params: changeRequestParamsSchema,
    query: changeRequestsQuerySchema,
    body: decideChangeRequestSchema,
  }),
  asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    const input = req.body as DecideChangeRequestInput;
    respond(res, await service.decide(req.params.id, subSchoolId, input, actorOf(req)));
  }),
);

export { router as changeRequestsRouter };
