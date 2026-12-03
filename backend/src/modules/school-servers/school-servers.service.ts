import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import { db } from '@/db';
import { schoolServers, serverActivationCodes } from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';
import {
  newActivationCode,
  newServerToken,
  normalizeActivationCode,
  sha256,
} from './school-servers.secrets';
import { queueOpenRequests } from './sync-journal';

/** How long a code stays usable: time to install the software at the school. */
export const ACTIVATION_CODE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Changes made at the school that the cloud had not received, as the server reported them. */
export type Backlog = {
  pending: number;
  oldestAt: Date | null;
  byTable: Record<string, number>;
  reportedAt: Date;
};

export type BacklogReport = {
  pending: number;
  oldestAt: Date | null;
  byTable: Record<string, number>;
};

export type ServerStatus = {
  status: 'none' | 'active' | 'revoked';
  server: {
    id: string;
    machineName: string | null;
    version: string | null;
    activatedAt: Date;
    lastSeenAt: Date | null;
    revokedAt: Date | null;
    /** What the server said of its backlog, and when; null until it first reports. */
    backlog: Backlog | null;
  } | null;
  pendingCode: { expiresAt: Date } | null;
};

/** One refusal for every bad code, so trying codes tells nothing about them. */
const invalidCode = () =>
  new AppError('ACTIVATION_CODE_INVALID', "Code d'activation invalide ou expiré", 400);

const pendingCodesOf = (subSchoolId: string, now: Date) =>
  and(
    eq(serverActivationCodes.subSchoolId, subSchoolId),
    isNull(serverActivationCodes.usedAt),
    isNull(serverActivationCodes.cancelledAt),
    gt(serverActivationCodes.expiresAt, now),
  );

/**
 * Setting up a campus's own server (ADR-013 D4): a one-time code generated in
 * the cloud turns a school PC into that campus's server, which then signs in
 * with its own token.
 */
export class SchoolServersService {
  async status(subSchoolId: string, now = new Date()): Promise<ServerStatus> {
    const [server] = await db
      .select()
      .from(schoolServers)
      .where(eq(schoolServers.subSchoolId, subSchoolId))
      .orderBy(desc(schoolServers.activatedAt))
      .limit(1);

    const [pending] = await db
      .select({ expiresAt: serverActivationCodes.expiresAt })
      .from(serverActivationCodes)
      .where(pendingCodesOf(subSchoolId, now))
      .limit(1);

    return {
      status: !server ? 'none' : server.revokedAt ? 'revoked' : 'active',
      server: server
        ? {
            id: server.id,
            machineName: server.machineName,
            version: server.version,
            activatedAt: server.activatedAt,
            lastSeenAt: server.lastSeenAt,
            revokedAt: server.revokedAt,
            backlog:
              server.reportedAt && server.pendingChanges !== null
                ? {
                    pending: server.pendingChanges,
                    oldestAt: server.pendingOldestAt,
                    byTable: server.pendingByTable ?? {},
                    reportedAt: server.reportedAt,
                  }
                : null,
          }
        : null,
      pendingCode: pending ?? null,
    };
  }

  /** A new code for the campus, shown once. The one still pending, if any, stops working. */
  async generateCode(
    subSchoolId: string,
    createdBy: string,
    now = new Date(),
  ): Promise<{ code: string; expiresAt: Date }> {
    const code = newActivationCode();
    const expiresAt = new Date(now.getTime() + ACTIVATION_CODE_TTL_MS);

    await db.transaction(async (tx) => {
      await tx
        .update(serverActivationCodes)
        .set({ cancelledAt: now })
        .where(pendingCodesOf(subSchoolId, now));
      await tx
        .insert(serverActivationCodes)
        .values({ subSchoolId, codeHash: sha256(code), createdBy, expiresAt });
    });

    return { code, expiresAt };
  }

  /**
   * Turns the PC that holds a valid code into its campus's server. Any server
   * the campus had is revoked: one active server per campus (ADR-013 D2). The
   * token is returned once and only its hash is kept.
   */
  async activate(
    input: { code: string; machineName?: string; version?: string },
    now = new Date(),
  ): Promise<{ serverId: string; subSchoolId: string; token: string }> {
    const codeHash = sha256(normalizeActivationCode(input.code));
    const token = newServerToken();

    return db.transaction(async (tx) => {
      // Locked, so two PCs trying the same code at once cannot both succeed.
      const [code] = await tx
        .select()
        .from(serverActivationCodes)
        .where(eq(serverActivationCodes.codeHash, codeHash))
        .for('update');

      if (!code || code.usedAt || code.cancelledAt || code.expiresAt <= now) {
        throw invalidCode();
      }

      await tx
        .update(schoolServers)
        .set({ revokedAt: now })
        .where(
          and(eq(schoolServers.subSchoolId, code.subSchoolId), isNull(schoolServers.revokedAt)),
        );

      const [server] = await tx
        .insert(schoolServers)
        .values({
          subSchoolId: code.subSchoolId,
          tokenHash: sha256(token),
          machineName: input.machineName ?? null,
          version: input.version ?? null,
          activatedAt: now,
          lastSeenAt: now,
        })
        .returning({ id: schoolServers.id });

      await queueOpenRequests(tx, server.id, code.subSchoolId);

      await tx
        .update(serverActivationCodes)
        .set({ usedAt: now, serverId: server.id })
        .where(eq(serverActivationCodes.id, code.id));

      return { serverId: server.id, subSchoolId: code.subSchoolId, token };
    });
  }

  /**
   * What a server says of its own backlog. The cloud keeps the last report and
   * when it came, and never counts it itself: it cannot see the school's database.
   */
  async recordBacklog(serverId: string, report: BacklogReport, now = new Date()): Promise<void> {
    await db
      .update(schoolServers)
      .set({
        pendingChanges: report.pending,
        pendingOldestAt: report.oldestAt,
        pendingByTable: report.byTable,
        reportedAt: now,
      })
      .where(and(eq(schoolServers.id, serverId), isNull(schoolServers.revokedAt)));
  }

  /** Stops the campus's server from reaching the cloud: a stolen or replaced PC. */
  async revoke(subSchoolId: string, revokedBy: string, now = new Date()): Promise<void> {
    const revoked = await db
      .update(schoolServers)
      .set({ revokedAt: now, revokedBy })
      .where(and(eq(schoolServers.subSchoolId, subSchoolId), isNull(schoolServers.revokedAt)))
      .returning({ id: schoolServers.id });

    if (revoked.length === 0) {
      throw new AppError('NOT_FOUND', 'Aucun serveur actif pour ce campus', 404);
    }
  }

  /** The active server a token belongs to, or null. Records that it was seen. */
  async authenticate(token: string, now = new Date()): Promise<Express.SchoolServer | null> {
    const [server] = await db
      .update(schoolServers)
      .set({ lastSeenAt: now })
      .where(and(eq(schoolServers.tokenHash, sha256(token)), isNull(schoolServers.revokedAt)))
      .returning({ id: schoolServers.id, subSchoolId: schoolServers.subSchoolId });

    return server ?? null;
  }
}
