import bcrypt from 'bcryptjs';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { parents, students, teacherSchools, users, workers } from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';
import { env } from '@/config/env';
import type { LoginDto, RegisterDto } from './auth.schema';
import type { UserRole } from '@/shared/types/express';
import { createIdentifiers, findUserByIdentifier } from './user-identifiers.service';

export interface TokenPayload {
  id: string;
  email?: string;
  phone?: string;
  username?: string;
  role: UserRole;
  schoolId: string;
  subSchoolId?: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface CreatedUser {
  id: string;
  email?: string;
  role: UserRole;
}

/** A deactivated account can neither sign in nor renew a session it already had. */
function assertActive(user: typeof users.$inferSelect): void {
  if (user.isActive === 'false') {
    throw new AppError('UNAUTHORIZED', 'Account deactivated', 401);
  }
}

export class AuthService {
  async register(input: RegisterDto, actor: Express.User): Promise<CreatedUser> {
    await this.assertProfileInActorScope(input, actor);

    const password = await bcrypt.hash(input.password, 10);

    const user = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(users)
        .values({
          password,
          role: input.role,
          workerId: input.workerId,
          teacherId: input.teacherId,
          studentId: input.studentId,
          parentId: input.parentId,
        })
        .returning();

      await createIdentifiers(
        created.id,
        { email: input.email, phone: input.phone, username: input.username },
        tx,
      );

      return created;
    });

    return { id: user.id, email: input.email, role: user.role as UserRole };
  }

  private async assertProfileInActorScope(input: RegisterDto, actor: Express.User): Promise<void> {
    // A secretary never creates an account holding as many rights as hers, or more. The treasurer
    // holds the money of the school: that account is handed out by the direction.
    if (
      actor.role === 'secretary' &&
      ['admin', 'director', 'secretary', 'treasurer'].includes(input.role)
    ) {
      throw new AppError('FORBIDDEN', 'Ce rôle doit être attribué par la direction', 403);
    }

    // A secretary holds rights on documents that an admin does not have.
    if (input.role === 'secretary' && !['super_admin', 'director'].includes(actor.role)) {
      throw new AppError('FORBIDDEN', 'Seul un directeur peut créer un compte secrétaire', 403);
    }

    if (actor.role === 'super_admin') {
      return;
    }

    const { subSchoolId } = actor;

    if (!subSchoolId) {
      throw new AppError('FORBIDDEN', 'Aucune sous-école associée à ce compte', 403);
    }

    const scoped = async (found: unknown): Promise<void> => {
      if (!found) {
        throw new AppError('FORBIDDEN', 'Profil hors de votre sous-école', 403);
      }
    };

    if (input.workerId) {
      const [row] = await db
        .select({ id: workers.id })
        .from(workers)
        .where(and(eq(workers.id, input.workerId), eq(workers.subSchoolId, subSchoolId)))
        .limit(1);
      await scoped(row);
    }

    if (input.teacherId) {
      const [row] = await db
        .select({ id: teacherSchools.id })
        .from(teacherSchools)
        .where(
          and(
            eq(teacherSchools.teacherId, input.teacherId),
            eq(teacherSchools.subSchoolId, subSchoolId),
          ),
        )
        .limit(1);
      await scoped(row);
    }

    if (input.studentId) {
      const [row] = await db
        .select({ id: students.id })
        .from(students)
        .where(and(eq(students.id, input.studentId), eq(students.subSchoolId, subSchoolId)))
        .limit(1);
      await scoped(row);
    }

    if (input.parentId) {
      const [row] = await db
        .select({ id: parents.id })
        .from(parents)
        .where(and(eq(parents.id, input.parentId), eq(parents.subSchoolId, subSchoolId)))
        .limit(1);
      await scoped(row);
    }
  }

  async login(input: LoginDto): Promise<AuthTokens> {
    const user = await findUserByIdentifier(input.identifier);

    if (!user) {
      throw new AppError('UNAUTHORIZED', 'Invalid credentials', 401);
    }

    const valid = await bcrypt.compare(input.password, user.password);
    if (!valid) {
      throw new AppError('UNAUTHORIZED', 'Invalid credentials', 401);
    }
    // Checked after the password, so a wrong password reveals nothing about the account.
    assertActive(user);

    await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));

    return this.generateTokens(await this.buildPayload(user));
  }

  async refresh(refreshToken: string): Promise<AuthTokens> {
    let payload: TokenPayload;

    try {
      payload = jwt.verify(refreshToken, env.JWT_REFRESH_SECRET) as TokenPayload;
    } catch {
      throw new AppError('UNAUTHORIZED', 'Invalid or expired refresh token', 401);
    }

    const [user] = await db.select().from(users).where(eq(users.id, payload.id)).limit(1);

    if (!user) {
      throw new AppError('UNAUTHORIZED', 'User not found', 401);
    }
    assertActive(user);
    // A new password ends the sessions begun before it. (Their access token, short
    // as it is, runs out by itself.)
    const issuedAt = ((payload as { iat?: number }).iat ?? 0) * 1000;
    if (
      user.passwordChangedAt &&
      issuedAt < Math.floor(user.passwordChangedAt.getTime() / 1000) * 1000
    ) {
      throw new AppError('UNAUTHORIZED', 'Session ended: the password was changed', 401);
    }

    // The refresh token only carries the user id: the new access token is
    // rebuilt from the database, so a changed role or school applies at once.
    return this.generateTokens(await this.buildPayload(user));
  }

  /** Fresh tokens for an account, read from the database as a login does. */
  async issueTokensFor(userId: string): Promise<AuthTokens> {
    const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user) throw new AppError('NOT_FOUND', 'User not found', 404);
    return this.generateTokens(await this.buildPayload(user));
  }

  async me(userId: string): Promise<TokenPayload> {
    const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);

    if (!user) {
      throw new AppError('NOT_FOUND', 'User not found', 404);
    }

    return this.buildPayload(user);
  }

  /** What an access token says about the user: identity, role and school, read fresh. */
  private async buildPayload(user: typeof users.$inferSelect): Promise<TokenPayload> {
    const context = await this.resolveContext(user);

    return {
      id: user.id,
      email: user.email ?? undefined,
      phone: user.phone ?? undefined,
      username: user.username ?? undefined,
      role: user.role as UserRole,
      schoolId: context.schoolId,
      subSchoolId: context.subSchoolId,
    };
  }

  async resolveContext(user: typeof users.$inferSelect): Promise<{
    schoolId: string;
    subSchoolId?: string;
  }> {
    const { workers, teachers, teacherSchools, students, parents, subSchools } =
      await import('@/db/schema');

    switch (user.role) {
      case 'admin':
      case 'director':
      case 'worker':
      case 'secretary':
      case 'treasurer': {
        if (!user.workerId) return { schoolId: '' };

        const [worker] = await db
          .select({ subSchoolId: workers.subSchoolId })
          .from(workers)
          .where(eq(workers.id, user.workerId))
          .limit(1);

        if (!worker) return { schoolId: '' };

        const [sub] = await db
          .select({ schoolId: subSchools.schoolId })
          .from(subSchools)
          .where(eq(subSchools.id, worker.subSchoolId))
          .limit(1);

        return { schoolId: sub.schoolId, subSchoolId: worker.subSchoolId };
      }

      case 'teacher': {
        if (!user.teacherId) return { schoolId: '' };

        const [ts] = await db
          .select({ subSchoolId: teacherSchools.subSchoolId })
          .from(teacherSchools)
          .where(eq(teacherSchools.teacherId, user.teacherId))
          .limit(1);

        if (!ts) return { schoolId: '' };

        const [sub] = await db
          .select({ schoolId: subSchools.schoolId })
          .from(subSchools)
          .where(eq(subSchools.id, ts.subSchoolId))
          .limit(1);

        return { schoolId: sub.schoolId, subSchoolId: ts.subSchoolId };
      }

      case 'student': {
        if (!user.studentId) return { schoolId: '' };

        const [student] = await db
          .select({ subSchoolId: students.subSchoolId })
          .from(students)
          .where(eq(students.id, user.studentId))
          .limit(1);

        if (!student) return { schoolId: '' };

        const [sub] = await db
          .select({ schoolId: subSchools.schoolId })
          .from(subSchools)
          .where(eq(subSchools.id, student.subSchoolId))
          .limit(1);

        return { schoolId: sub.schoolId, subSchoolId: student.subSchoolId };
      }

      case 'parent': {
        if (!user.parentId) return { schoolId: '' };

        const [parent] = await db
          .select({ subSchoolId: parents.subSchoolId })
          .from(parents)
          .where(eq(parents.id, user.parentId))
          .limit(1);

        if (!parent) return { schoolId: '' };

        const [sub] = await db
          .select({ schoolId: subSchools.schoolId })
          .from(subSchools)
          .where(eq(subSchools.id, parent.subSchoolId))
          .limit(1);

        return { schoolId: sub.schoolId, subSchoolId: parent.subSchoolId };
      }

      default:
        return { schoolId: '' };
    }
  }

  private generateTokens(payload: TokenPayload): AuthTokens {
    const accessOptions: SignOptions = {
      expiresIn: env.JWT_ACCESS_EXPIRES_IN as SignOptions['expiresIn'],
    };

    const refreshOptions: SignOptions = {
      expiresIn: env.JWT_REFRESH_EXPIRES_IN as SignOptions['expiresIn'],
    };

    const accessToken = jwt.sign(payload, env.JWT_ACCESS_SECRET, accessOptions);

    const refreshToken = jwt.sign({ id: payload.id }, env.JWT_REFRESH_SECRET, refreshOptions);

    return { accessToken, refreshToken };
  }
}
