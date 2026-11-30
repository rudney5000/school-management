import type { NextFunction, Request, Response } from 'express';
import { env } from '@/config/env';
import { AppError } from '@/shared/errors/app-error';

/**
 * Refuses a change on a school's server to what only the cloud writes:
 * templates, rules, grading scales (ADR-011, family 2). They are designed in the
 * cloud and come down to the school, so a copy edited at the school would be
 * overwritten and could never go back up. Reading stays open.
 */
export function cloudOnlyWrites(req: Request, _res: Response, next: NextFunction): void {
  if (env.DEPLOYMENT_MODE === 'school' && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    next(
      new AppError(
        'CLOUD_ONLY',
        "Cela se modifie dans le cloud : l'école le reçoit à sa prochaine synchronisation.",
        409,
      ),
    );
    return;
  }
  next();
}
