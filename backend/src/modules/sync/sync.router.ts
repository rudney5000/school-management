import { Router, type Request, type Response } from 'express';
import { authenticate } from '@/middleware/authenticate';
import { currentSyncSender } from '@/lib/school-server/sync-sender';
import { asyncHandler } from '@/shared/utils/async-handler';
import { respond } from '@/shared/utils/respond';

/**
 * How this server's sync with the cloud stands, for the connection banner of
 * the desktop app (ADR-010 D6). In the cloud, or on a school's server not set
 * up yet, there is nothing to send: `enabled` is false.
 */
export const syncRouter = Router();

syncRouter.get(
  '/status',
  authenticate,
  asyncHandler(async (_req: Request, res: Response) => {
    const sender = currentSyncSender();
    respond(res, sender ? { enabled: true, ...(await sender.status()) } : { enabled: false });
  }),
);
