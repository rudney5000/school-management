import { Router, type Request } from 'express';
import { z } from 'zod';
import { documentRequests } from '@/db/schema';
import { authenticate } from '@/middleware/authenticate';
import { cloudOnlyWrites } from '@/middleware/cloud-only';
import { authorize } from '@/middleware/authorize';
import { AppError } from '@/shared/errors/app-error';
import { asyncHandler } from '@/shared/utils/async-handler';
import { respond } from '@/shared/utils/respond';
import { assertSubSchoolAllowed } from '@/shared/utils/resolvers/subSchoolId/subSchool.resolver';
import { validate } from '@/shared/utils/validate';
import { DocumentRequestsService } from './document-requests.service';

const idParams = z.object({ id: z.string().uuid() });
const templateParams = z.object({ templateId: z.string().uuid() });
const schoolQuery = z.object({ subSchoolId: z.string().uuid() });
const listQuery = schoolQuery.extend({
  status: z.enum(documentRequests.status.enumValues).optional(),
});
const createBody = z.object({
  studentId: z.string().uuid(),
  templateId: z.string().uuid(),
  academicPeriodId: z.string().uuid().optional(),
  note: z.string().trim().max(500).optional(),
});
const rejectBody = z.object({ reason: z.string().trim().min(1).max(500) });
const requestableBody = z.object({ requestable: z.boolean() });

const router = Router();
const service = new DocumentRequestsService();

const family = authorize('student', 'parent');
/** Who answers requests: whoever issues documents. */
const staff = authorize('super_admin', 'director', 'secretary', 'admin');
/** Who decides what families may ask for: whoever designs templates. */
const manage = authorize('super_admin', 'director', 'secretary');

router.use(authenticate);

router.get(
  '/mine/options',
  family,
  asyncHandler(async (req, res) => {
    respond(res, await service.options(req.user!.id));
  }),
);
router.get(
  '/mine',
  family,
  asyncHandler(async (req, res) => {
    respond(res, await service.listMine(req.user!.id));
  }),
);
router.post(
  '/mine',
  cloudOnlyWrites,
  family,
  validate({ body: createBody }),
  asyncHandler(async (req, res) => {
    respond(res, await service.create(req.user!.id, req.body as z.infer<typeof createBody>), 201);
  }),
);
router.post(
  '/mine/:id/cancel',
  cloudOnlyWrites,
  family,
  validate({ params: idParams }),
  asyncHandler(async (req, res) => {
    await service.cancel(req.user!.id, req.params.id!);
    respond(res, null);
  }),
);

async function requestedSchool(req: Request): Promise<string> {
  const { subSchoolId } = req.query as { subSchoolId: string };
  await assertSubSchoolAllowed(req, subSchoolId);
  return subSchoolId;
}

router.get(
  '/templates',
  staff,
  validate({ query: schoolQuery }),
  asyncHandler(async (req, res) => {
    respond(res, await service.requestableTemplates(await requestedSchool(req)));
  }),
);
router.put(
  '/templates/:templateId',
  manage,
  cloudOnlyWrites,
  validate({ params: templateParams, query: schoolQuery, body: requestableBody }),
  asyncHandler(async (req, res) => {
    const subSchoolId = await requestedSchool(req);
    const { requestable } = req.body as z.infer<typeof requestableBody>;
    await service.setRequestable(subSchoolId, req.params.templateId!, requestable);
    respond(res, await service.requestableTemplates(subSchoolId));
  }),
);

router.get(
  '/',
  staff,
  validate({ query: listQuery }),
  asyncHandler(async (req, res) => {
    const { status } = req.query as unknown as z.infer<typeof listQuery>;
    respond(res, await service.list(await requestedSchool(req), status));
  }),
);
router.post(
  '/:id/reject',
  staff,
  validate({ params: idParams, body: rejectBody }),
  asyncHandler(async (req, res) => {
    const found = await service.find(req.params.id!);
    const missing = new AppError('NOT_FOUND', 'Demande introuvable', 404);
    if (!found) throw missing;
    // A request of another school reads as not found.
    await assertSubSchoolAllowed(req, found.subSchoolId).catch(() => {
      throw missing;
    });
    const { reason } = req.body as z.infer<typeof rejectBody>;
    await service.reject(req.user!.id, found.id, reason);
    respond(res, null);
  }),
);

export { router as documentRequestsRouter };
