import { and, eq, inArray } from 'drizzle-orm';
import type { Request } from 'express';
import { db } from '@/db';
import { teacherSchools, users } from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';

/**
 * The teacher each grade or attendance entry is recorded for (ADR-010 D4).
 *
 * A teacher always enters for themselves: the server sets it from the session,
 * and naming a colleague is refused. A director or an admin may enter for any
 * teacher of the sub-school (delegated entry), or for nobody; the teacher they
 * name must work in that sub-school.
 *
 * Returns one teacher id (or null) per requested value, in the same order.
 */
export async function resolveEntryTeachers(
  req: Request,
  subSchoolId: string,
  requested: ReadonlyArray<string | null | undefined>,
): Promise<(string | null)[]> {
  const user = req.user;
  if (!user) throw new AppError('UNAUTHORIZED', 'Utilisateur non authentifié', 401);

  if (user.role === 'teacher') {
    const own = await teacherOfAccount(user.id, subSchoolId);
    if (requested.some((id) => id && id !== own)) {
      throw new AppError(
        'FORBIDDEN',
        "Un enseignant ne peut pas saisir au nom d'un autre enseignant",
        403,
      );
    }
    return requested.map(() => own);
  }

  const named = [...new Set(requested.filter((id): id is string => !!id))];
  if (named.length > 0) {
    const found = await db
      .select({ teacherId: teacherSchools.teacherId })
      .from(teacherSchools)
      .where(
        and(inArray(teacherSchools.teacherId, named), eq(teacherSchools.subSchoolId, subSchoolId)),
      );
    if (found.length !== named.length) {
      throw new AppError('NOT_FOUND', 'Enseignant introuvable dans cette sous-école', 404);
    }
  }
  return requested.map((id) => id ?? null);
}

export async function resolveEntryTeacher(
  req: Request,
  subSchoolId: string,
  requested: string | null | undefined,
): Promise<string | null> {
  const [teacherId] = await resolveEntryTeachers(req, subSchoolId, [requested]);
  return teacherId;
}

/** The teacher profile behind a teacher account, which must work in the sub-school. */
export async function teacherOfAccount(userId: string, subSchoolId: string): Promise<string> {
  const [row] = await db
    .select({ teacherId: users.teacherId })
    .from(users)
    .innerJoin(
      teacherSchools,
      and(
        eq(teacherSchools.teacherId, users.teacherId),
        eq(teacherSchools.subSchoolId, subSchoolId),
      ),
    )
    .where(eq(users.id, userId))
    .limit(1);

  if (!row?.teacherId) {
    throw new AppError('FORBIDDEN', 'Aucun profil enseignant dans cette sous-école', 403);
  }
  return row.teacherId;
}
