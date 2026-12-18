import type { Request, Response, NextFunction } from 'express';
import { AppError } from '@/shared/errors/app-error';
import { asyncHandler } from '@/shared/utils/async-handler';
import { readableStudentIds } from '@/shared/utils/resolvers/readable-students';

/**
 * Lets a student reach only their own record and a parent only their children's; any other
 * role goes through. The student is named by `req.params[param]`, else the `studentId`
 * query or body field.
 */
export const restrictToOwnStudent = (param = 'studentId') =>
  asyncHandler(async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const allowed = await readableStudentIds(req.user!);
    if (allowed === null) return next();

    const studentId =
      (req.params[param] as string | undefined) ??
      (req.query.studentId as string | undefined) ??
      req.body?.studentId;

    if (!studentId) {
      throw new AppError('BAD_REQUEST', 'studentId requis', 400);
    }
    if (!allowed.includes(studentId)) {
      throw new AppError('FORBIDDEN', 'Accès refusé', 403);
    }
    next();
  });
