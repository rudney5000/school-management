import { createHash, randomInt } from 'crypto';
import bcrypt from 'bcryptjs';
import { and, desc, eq, isNull, lt, sql } from 'drizzle-orm';
import { db } from '@/db';
import { passwordResetCodes, users } from '@/db/schema';
import { env } from '@/config/env';
import { assertAccountsWrittenHere } from '@/lib/sync/direct-edit';
import { AppError } from '@/shared/errors/app-error';
import { findUserByIdentifier } from './user-identifiers.service';

/** How long a code works, and how many wrong tries it survives (ADR-010 D4). */
export const RESET_CODE_TTL_MS = 15 * 60 * 1000;
export const RESET_CODE_MAX_ATTEMPTS = 5;

/** No 0/O, 1/I/L, so a code read aloud or copied by hand stays right. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const LENGTH = 8;

/** `K7QM-4XPA`: about 40 bits, 15 minutes, 5 tries, once. */
export function newResetCode(): string {
  const chars = Array.from({ length: LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]);
  return `${chars.slice(0, 4).join('')}-${chars.slice(4).join('')}`;
}

/** The code as typed (any case, spaces or dashes) reduced to what was generated. */
export const normalizeResetCode = (input: string): string =>
  input.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Tied to the account and to this server: a hash alone gives no usable code. */
const hashOf = (userId: string, code: string): string =>
  createHash('sha256')
    .update(`${userId}:${normalizeResetCode(code)}:${env.JWT_ACCESS_SECRET}`)
    .digest('hex');

/** The roles a director may hand a code to: never one with as many rights as theirs, or more. */
const RESETTABLE_ROLES = ['teacher', 'worker', 'secretary', 'treasurer', 'parent', 'student'];

const invalidCode = () =>
  new AppError('OTP_INVALID', 'Code invalide ou expiré : demandez-en un nouveau', 400);

/** The campuses an account belongs to: the same rule the database guard uses. */
async function campusesOf(userId: string): Promise<string[]> {
  const rows = await db.execute<{ campuses: string[] }>(
    sql`SELECT ecolinga_campuses_of('users', to_jsonb(u)) AS campuses FROM users u WHERE u.id = ${userId}`,
  );
  return rows[0]?.campuses ?? [];
}

/** The hash of a password, and the instant that ends every session begun before it. */
async function newPassword(password: string) {
  return { password: await bcrypt.hash(password, 10), passwordChangedAt: new Date() };
}

type Tx = Parameters<Parameters<(typeof db)['transaction']>[0]>[0];

/**
 * A new one-time code for an account, cancelling the one still waiting. Who may
 * ask for one, and how long it lasts, is the caller's to decide.
 */
export async function issueResetCode(
  tx: Tx,
  {
    userId,
    createdBy,
    expiresAt,
    now,
  }: { userId: string; createdBy: string; expiresAt: Date; now: Date },
): Promise<string> {
  const code = newResetCode();
  await tx
    .update(passwordResetCodes)
    .set({ cancelledAt: now })
    .where(
      and(
        eq(passwordResetCodes.userId, userId),
        isNull(passwordResetCodes.usedAt),
        isNull(passwordResetCodes.cancelledAt),
      ),
    );
  await tx
    .insert(passwordResetCodes)
    .values({ userId, codeHash: hashOf(userId, code), createdBy, expiresAt });
  return code;
}

export class PasswordService {
  /**
   * A one-time code for an account of the actor's school, to be handed over in
   * person. The director never learns the password, and the person chooses it.
   * A new code cancels the one still waiting.
   */
  async generateCode(
    actor: Express.User,
    identifier: string,
    now = new Date(),
  ): Promise<{ code: string; expiresAt: Date }> {
    const target = await findUserByIdentifier(identifier);
    const campuses = target ? await campusesOf(target.id) : [];
    // One refusal for an unknown account and for one of another school.
    const mine =
      actor.role === 'super_admin' || (!!actor.subSchoolId && campuses.includes(actor.subSchoolId));
    if (!target || !mine) throw new AppError('NOT_FOUND', 'Compte introuvable', 404);
    if (!RESETTABLE_ROLES.includes(target.role)) {
      throw new AppError('FORBIDDEN', 'Ce compte ne se réinitialise pas par un code', 403);
    }
    await assertAccountsWrittenHere(campuses);

    const expiresAt = new Date(now.getTime() + RESET_CODE_TTL_MS);
    const code = await db.transaction((tx) =>
      issueResetCode(tx, { userId: target.id, createdBy: actor.id, expiresAt, now }),
    );
    return { code, expiresAt };
  }

  /**
   * Chooses a new password with a code. The code works once, for 15 minutes and a
   * few tries, whoever tries; every other session of the account ends. A wrong
   * try is counted in its own statement: nothing rolls it back with the refusal.
   */
  async resetWithCode(
    identifier: string,
    code: string,
    password: string,
    now = new Date(),
  ): Promise<void> {
    const target = await findUserByIdentifier(identifier);
    if (!target) throw invalidCode();

    const [latest] = await db
      .select()
      .from(passwordResetCodes)
      .where(
        and(
          eq(passwordResetCodes.userId, target.id),
          isNull(passwordResetCodes.usedAt),
          isNull(passwordResetCodes.cancelledAt),
        ),
      )
      .orderBy(desc(passwordResetCodes.createdAt))
      .limit(1);
    if (!latest || latest.expiresAt <= now) throw invalidCode();

    const tooMany = () =>
      new AppError('TOO_MANY_ATTEMPTS', 'Trop d’essais : demandez un nouveau code', 429);
    const open = and(
      eq(passwordResetCodes.id, latest.id),
      isNull(passwordResetCodes.usedAt),
      isNull(passwordResetCodes.cancelledAt),
      lt(passwordResetCodes.attempts, RESET_CODE_MAX_ATTEMPTS),
    );

    if (latest.codeHash !== hashOf(target.id, code)) {
      const counted = await db
        .update(passwordResetCodes)
        .set({ attempts: sql`${passwordResetCodes.attempts} + 1` })
        .where(open)
        .returning({ id: passwordResetCodes.id });
      throw counted.length > 0 ? invalidCode() : tooMany();
    }

    await db.transaction(async (tx) => {
      // The right code, once: two tries at the same time cannot both succeed.
      const used = await tx
        .update(passwordResetCodes)
        .set({ usedAt: now })
        .where(open)
        .returning({ id: passwordResetCodes.id });
      if (used.length === 0) throw tooMany();
      await tx
        .update(users)
        .set(await newPassword(password))
        .where(eq(users.id, target.id));
    });
  }

  /** The person's own password, given the old one; their other sessions end. */
  async change(userId: string, current: string, password: string): Promise<void> {
    const [user] = await db.select().from(users).where(eq(users.id, userId));
    if (!user) throw new AppError('NOT_FOUND', 'User not found', 404);
    if (!(await bcrypt.compare(current, user.password))) {
      throw new AppError('UNAUTHORIZED', 'Mot de passe actuel incorrect', 401);
    }
    await assertAccountsWrittenHere(await campusesOf(userId));
    await db
      .update(users)
      .set(await newPassword(password))
      .where(eq(users.id, userId));
  }
}
