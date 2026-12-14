import { Router, type Request, type Response } from 'express';
import type { z } from 'zod';
import { authenticate } from '@/middleware/authenticate';
import { authorize } from '@/middleware/authorize';
import { asyncHandler } from '@/shared/utils/async-handler';
import { respond } from '@/shared/utils/respond';
import { validate } from '@/shared/utils/validate';
import {
  acceptSchema,
  listQuerySchema,
  paramsSchema,
  placesQuerySchema,
  rejectSchema,
  signupSchema,
} from './school-signups.schema';
import { SchoolSignupsService } from './school-signups.service';

const service = new SchoolSignupsService();
const router = Router();

/** Public: the form of the site. It only records a request. */
router.post(
  '/',
  validate({ body: signupSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    respond(res, await service.submit(req.body as z.infer<typeof signupSchema>), 201);
  }),
);

/** Public: the place names schools added, to suggest them to the next one. */
router.get(
  '/places',
  validate({ query: placesQuerySchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const { country } = req.query as z.infer<typeof placesQuerySchema>;
    respond(res, await service.addedPlaces(country));
  }),
);

// Everything below is the platform's administration: no school's account.
router.use(authenticate, authorize('super_admin'));

router.get(
  '/',
  validate({ query: listQuerySchema }),
  asyncHandler(async (req: Request, res: Response) => {
    respond(res, await service.list((req.query as z.infer<typeof listQuerySchema>).status));
  }),
);

router.get(
  '/count',
  asyncHandler(async (_req: Request, res: Response) => {
    respond(res, await service.pendingCount());
  }),
);

router.get(
  '/:id',
  validate({ params: paramsSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    respond(res, await service.get(req.params.id!));
  }),
);

router.post(
  '/:id/accept',
  validate({ params: paramsSchema, body: acceptSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    // The answer holds a code that opens the director's account.
    res.set('Cache-Control', 'no-store');
    const body = req.body as z.infer<typeof acceptSchema>;
    respond(res, await service.accept(req.params.id!, body, req.user!.id), 201);
  }),
);

router.post(
  '/:id/reject',
  validate({ params: paramsSchema, body: rejectSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const { reason } = req.body as z.infer<typeof rejectSchema>;
    await service.reject(req.params.id!, reason, req.user!.id);
    respond(res, { rejected: true });
  }),
);

router.post(
  '/:id/access-code',
  validate({ params: paramsSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    res.set('Cache-Control', 'no-store');
    respond(res, await service.renewAccessCode(req.params.id!, req.user!.id), 201);
  }),
);

export { router as schoolSignupsRouter };
