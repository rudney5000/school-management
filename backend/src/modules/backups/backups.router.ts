import { Router, type Request, type Response } from 'express';
import { authenticate } from '@/middleware/authenticate';
import { authorize } from '@/middleware/authorize';
import { currentBackupScheduler } from '@/lib/school-server/backup-scheduler';
import { AppError } from '@/shared/errors/app-error';
import { asyncHandler } from '@/shared/utils/async-handler';
import { respond } from '@/shared/utils/respond';

/**
 * The backups of a school's server, for its control screen (ADR-015 D8, D10).
 * In the cloud, or without BACKUP_DIR, there are none: `enabled` is false.
 */
export const backupsRouter = Router();

backupsRouter.use(authenticate, authorize('director', 'admin'));

backupsRouter.get(
  '/',
  asyncHandler(async (_req: Request, res: Response) => {
    const scheduler = currentBackupScheduler();
    respond(res, scheduler ? { enabled: true, ...(await scheduler.status()) } : { enabled: false });
  }),
);

/** Backs up now, and answers once the backup is done. */
backupsRouter.post(
  '/',
  asyncHandler(async (_req: Request, res: Response) => {
    const scheduler = currentBackupScheduler();
    if (!scheduler) {
      throw new AppError(
        'NOT_CONFIGURED',
        "Les sauvegardes n'existent que sur le serveur de l'école",
        409,
      );
    }
    respond(res, await scheduler.run('manual'), 201);
  }),
);
