import { randomBytes } from 'crypto';
import bcrypt from 'bcryptjs';
import { and, asc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { users, workers } from '@/db/schema';
import { assertAccountsWrittenHere } from '@/lib/sync/direct-edit';
import { AppError } from '@/shared/errors/app-error';
import { isUniqueViolation } from '@/shared/utils/pg-errors';
import { issueResetCode } from '@/modules/auth/password.service';
import { createIdentifiers } from '@/modules/auth/user-identifiers.service';
import { STAFF_ROLES, type CreateStaffAccountDto, type StaffRole } from './staff-accounts.schema';

/** How long the code handed over with a new account, or a new code, works. */
export const HANDOVER_CODE_TTL_MS = 72 * 60 * 60 * 1000;

const notFound = () => new AppError('NOT_FOUND', 'Compte introuvable', 404);

export interface StaffAccount {
  userId: string;
  role: string;
  /** The roles handed out here can be changed or turned off; the school's own cannot. */
  managed: boolean;
  isActive: boolean;
  email: string | null;
  phone: string | null;
  username: string | null;
  lastLoginAt: Date | null;
}

export interface StaffMember {
  workerId: string;
  firstName: string;
  lastName: string;
  jobTitle: string | null;
  email: string;
  phone: string | null;
  account: StaffAccount | null;
}

/** Who may hand out a role: the secretary holds rights on documents an admin does not have. */
function assertMayGive(actor: Express.User, role: StaffRole): void {
  if (role === 'secretary' && !['super_admin', 'director'].includes(actor.role)) {
    throw new AppError('FORBIDDEN', 'Seul un directeur peut créer un compte secrétaire', 403);
  }
}

/** The accounts of the staff of a campus: handed over with a code, never with a password. */
export class StaffAccountsService {
  /** The staff of the campus, each with their account if they have one. No salary is read. */
  async list(subSchoolId: string): Promise<StaffMember[]> {
    const rows = await db
      .select({
        workerId: workers.id,
        firstName: workers.firstName,
        lastName: workers.lastName,
        jobTitle: workers.jobTitle,
        email: workers.email,
        phone: workers.phone,
        userId: users.id,
        role: users.role,
        isActive: users.isActive,
        accountEmail: users.email,
        accountPhone: users.phone,
        username: users.username,
        lastLoginAt: users.lastLoginAt,
      })
      .from(workers)
      .leftJoin(users, eq(users.workerId, workers.id))
      .where(eq(workers.subSchoolId, subSchoolId))
      .orderBy(asc(workers.lastName), asc(workers.firstName));

    return rows.map((row) => ({
      workerId: row.workerId,
      firstName: row.firstName,
      lastName: row.lastName,
      jobTitle: row.jobTitle,
      email: row.email,
      phone: row.phone,
      account: row.userId
        ? {
            userId: row.userId,
            role: row.role!,
            managed: (STAFF_ROLES as readonly string[]).includes(row.role!),
            isActive: row.isActive !== 'false',
            email: row.accountEmail,
            phone: row.accountPhone,
            username: row.username,
            lastLoginAt: row.lastLoginAt,
          }
        : null,
    }));
  }

  /** An account of the campus that the screen may change: never one of the school's own. */
  private async managedAccount(userId: string, subSchoolId: string) {
    const [row] = await db
      .select({ id: users.id, role: users.role, workerId: users.workerId })
      .from(users)
      .innerJoin(workers, eq(workers.id, users.workerId))
      .where(and(eq(users.id, userId), eq(workers.subSchoolId, subSchoolId)));
    if (!row) throw notFound();
    if (!(STAFF_ROLES as readonly string[]).includes(row.role)) {
      throw new AppError('FORBIDDEN', 'Ce compte ne se gère pas ici', 403);
    }
    return row;
  }

  /**
   * Opens an account for a member of the staff. The password is one nobody knows: the person
   * chooses theirs with the one-time code that is handed over in person.
   */
  async create(
    subSchoolId: string,
    input: CreateStaffAccountDto,
    actor: Express.User,
  ): Promise<{ member: StaffMember; code: string; expiresAt: Date }> {
    assertMayGive(actor, input.role);
    await assertAccountsWrittenHere([subSchoolId]);

    const [worker] = await db
      .select()
      .from(workers)
      .where(and(eq(workers.id, input.workerId), eq(workers.subSchoolId, subSchoolId)));
    if (!worker) throw new AppError('NOT_FOUND', 'Membre du personnel introuvable', 404);
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.workerId, worker.id));
    if (existing) {
      throw new AppError('CONFLICT', 'Ce membre du personnel a déjà un compte', 409);
    }

    const identifier = input.identifier ?? { type: 'email' as const, value: worker.email };
    const now = new Date();
    const expiresAt = new Date(now.getTime() + HANDOVER_CODE_TTL_MS);
    let code: string;
    try {
      code = await db.transaction(async (tx) => {
        const [created] = await tx
          .insert(users)
          .values({
            password: await bcrypt.hash(randomBytes(24).toString('hex'), 10),
            role: input.role,
            workerId: worker.id,
          })
          .returning({ id: users.id });
        await createIdentifiers(created!.id, { [identifier.type]: identifier.value }, tx);
        return issueResetCode(tx, { userId: created!.id, createdBy: actor.id, expiresAt, now });
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppError('CONFLICT', 'Cet identifiant est déjà utilisé', 409);
      }
      throw error;
    }
    const member = (await this.list(subSchoolId)).find((m) => m.workerId === worker.id)!;
    return { member, code, expiresAt };
  }

  /** A new code for an account that was never opened or whose password is lost. */
  async newCode(subSchoolId: string, userId: string, actor: Express.User) {
    const target = await this.managedAccount(userId, subSchoolId);
    assertMayGive(actor, target.role as StaffRole);
    await assertAccountsWrittenHere([subSchoolId]);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + HANDOVER_CODE_TTL_MS);
    const code = await db.transaction((tx) =>
      issueResetCode(tx, { userId, createdBy: actor.id, expiresAt, now }),
    );
    return { code, expiresAt };
  }

  async changeRole(subSchoolId: string, userId: string, role: StaffRole, actor: Express.User) {
    const target = await this.managedAccount(userId, subSchoolId);
    // Giving or taking away the secretary's rights is the director's, like opening the account.
    assertMayGive(actor, role);
    assertMayGive(actor, target.role as StaffRole);
    if (target.id === actor.id) {
      throw new AppError('FORBIDDEN', 'Vous ne changez pas votre propre rôle', 403);
    }
    await assertAccountsWrittenHere([subSchoolId]);
    await db.update(users).set({ role, updatedAt: new Date() }).where(eq(users.id, userId));
  }

  /**
   * Turns an account off or on. An account turned off can neither sign in nor renew a session, and
   * the sessions begun before it end at once; the access token in hand runs out on its own.
   */
  async setActive(subSchoolId: string, userId: string, active: boolean, actor: Express.User) {
    const target = await this.managedAccount(userId, subSchoolId);
    assertMayGive(actor, target.role as StaffRole);
    if (target.id === actor.id) {
      throw new AppError('FORBIDDEN', 'Vous ne désactivez pas votre propre compte', 403);
    }
    await assertAccountsWrittenHere([subSchoolId]);
    const now = new Date();
    await db
      .update(users)
      .set({
        isActive: active ? 'true' : 'false',
        updatedAt: now,
        ...(active ? {} : { passwordChangedAt: now }),
      })
      .where(eq(users.id, userId));
  }
}
