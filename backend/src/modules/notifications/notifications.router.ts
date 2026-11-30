import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '@/middleware/authenticate';
import { asyncHandler } from '@/shared/utils/async-handler';
import { respond } from '@/shared/utils/respond';
import { validate } from '@/shared/utils/validate';
import { NotificationsService } from './notifications.service';

const idParams = z.object({ id: z.string().uuid() });

const router = Router();
const service = new NotificationsService();

/** Every account reads its own notifications, and no other's. */
router.use(authenticate);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    respond(res, await service.inbox(req.user!.id));
  }),
);
router.post(
  '/read-all',
  asyncHandler(async (req, res) => {
    await service.markAllRead(req.user!.id);
    respond(res, null);
  }),
);
router.post(
  '/:id/read',
  validate({ params: idParams }),
  asyncHandler(async (req, res) => {
    await service.markRead(req.user!.id, req.params.id!);
    respond(res, null);
  }),
);

export { router as notificationsRouter };
