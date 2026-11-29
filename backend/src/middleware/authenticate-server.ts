import type { NextFunction, Request, Response } from 'express';
import { SchoolServersService } from '@/modules/school-servers/school-servers.service';
import { AppError } from '@/shared/errors/app-error';
import { asyncHandler } from '@/shared/utils/async-handler';

const service = new SchoolServersService();

/**
 * For the routes a campus's own server calls (ADR-013, ADR-012): it presents
 * `Authorization: Server <token>`, never a person's session. A revoked server
 * is refused.
 */
export const authenticateServer = asyncHandler(
  async (req: Request, _res: Response, next: NextFunction) => {
    const header = req.headers.authorization ?? '';
    const token = header.startsWith('Server ') ? header.slice('Server '.length).trim() : '';
    if (!token) throw new AppError('UNAUTHORIZED', 'Missing server token', 401);

    const server = await service.authenticate(token);
    if (!server) throw new AppError('UNAUTHORIZED', 'Invalid or revoked server token', 401);

    req.schoolServer = server;
    next();
  },
);
