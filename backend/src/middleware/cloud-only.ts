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

/**
 * Refuses, on a school's server, what works only with the cloud: the chat,
 * cloud-only for everyone (ADR-011), and video calls and live classes, which
 * need LiveKit and the internet (ADR-010 D7). The interface already hides
 * them there (ADR-013 D6); this keeps a message written at the school from
 * staying there forever, since the chat is never synced.
 */
export function cloudOnly(_req: Request, _res: Response, next: NextFunction): void {
  if (env.DEPLOYMENT_MODE === 'school') {
    next(
      new AppError(
        'CLOUD_ONLY',
        'Disponible seulement dans le cloud : utilisez EcoLinga en ligne, avec internet.',
        409,
      ),
    );
    return;
  }
  next();
}
