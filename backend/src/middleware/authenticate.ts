import { and, eq } from 'drizzle-orm';
import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { env } from '@/config/env';
import { db } from '@/db';
import { subSchools } from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';
import type { TokenPayload } from '@/modules/auth/auth.service';

/** The campus an administrator of a group is working in, when it is not the one of their account. */
export const CAMPUS_HEADER = 'x-sub-school-id';

const uuid = z.string().uuid();

/**
 * Lets the administrator of a group work in another campus of it. The campus of the account is
 * only where they start: the one they name, which must belong to their own school, takes its
 * place for the whole request, so every read and every write that follows is in that campus. A
 * campus that is not theirs, or not a campus, is refused rather than ignored, so a write is
 * never aimed at a campus other than the one on screen.
 */
async function campusOf(user: NonNullable<Request['user']>, wanted: string): Promise<string> {
  const refused = new AppError('FORBIDDEN', 'Accès refusé à cette sous-école', 403);
  if (!uuid.safeParse(wanted).success || !uuid.safeParse(user.schoolId).success) throw refused;

  const [campus] = await db
    .select({ id: subSchools.id })
    .from(subSchools)
    .where(and(eq(subSchools.id, wanted), eq(subSchools.schoolId, user.schoolId)))
    .limit(1);
  if (!campus) throw refused;
  return campus.id;
}

export const authenticate = (req: Request, _res: Response, next: NextFunction): void => {
  const header = req.headers.authorization;

  if (!header?.startsWith('Bearer ')) {
    throw new AppError('UNAUTHORIZED', 'Missing authorization header', 401);
  }

  const token = header.slice(7);

  let payload: TokenPayload;
  try {
    payload = jwt.verify(token, env.JWT_ACCESS_SECRET) as TokenPayload;
  } catch {
    throw new AppError('UNAUTHORIZED', 'Invalid or expired token', 401);
  }

  req.user = {
    id: payload.id,
    email: payload.email,
    phone: payload.phone,
    username: payload.username,
    role: payload.role,
    schoolId: payload.schoolId,
    subSchoolId: payload.subSchoolId,
  };

  // Only the administrator of the group moves between campuses: for any other role the campus
  // of the account is the only one there is.
  const wanted = req.headers[CAMPUS_HEADER];
  if (req.user.role !== 'admin' || typeof wanted !== 'string' || wanted === req.user.subSchoolId) {
    next();
    return;
  }

  const user = req.user;
  campusOf(user, wanted).then((subSchoolId) => {
    user.subSchoolId = subSchoolId;
    next();
  }, next);
};
