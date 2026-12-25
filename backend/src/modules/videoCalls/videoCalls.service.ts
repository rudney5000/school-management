import { and, eq, isNull } from 'drizzle-orm';
import { randomUUID } from 'crypto';
import { AccessToken } from 'livekit-server-sdk';
import { db } from '@/db';
import { AppError } from '@/shared/errors/app-error';
import { assertInCampus } from '@/shared/utils/campus-ownership';
import { conversationMembers } from '@/db/schema';
import { requireLivekit } from '@/lib/livekit';
import type { CreateSessionDto } from './videoCalls.schema';
import { videoCallParticipants, videoCallSessions } from '@/db/schema/videoCallSessions';

export type VideoCallSessionRecord = typeof videoCallSessions.$inferSelect;

export type JoinSessionResult = {
  token: string;
  serverUrl: string;
  roomName: string;
  sessionId: string;
};

export class VideoCallsService {
  async findActiveByConversation(
    conversationId: string,
    subSchoolId: string,
  ): Promise<VideoCallSessionRecord | null> {
    const [session] = await db
      .select()
      .from(videoCallSessions)
      .where(
        and(
          eq(videoCallSessions.conversationId, conversationId),
          eq(videoCallSessions.subSchoolId, subSchoolId),
          eq(videoCallSessions.status, 'active'),
        ),
      );

    return session ?? null;
  }

  /** A call held on a conversation belongs to its members. */
  private async assertMember(conversationId: string, userId: string): Promise<void> {
    const [member] = await db
      .select({ userId: conversationMembers.userId })
      .from(conversationMembers)
      .where(
        and(
          eq(conversationMembers.conversationId, conversationId),
          eq(conversationMembers.userId, userId),
        ),
      )
      .limit(1);

    if (!member) throw new AppError('FORBIDDEN', 'Accès refusé', 403);
  }

  async findById(sessionId: string, subSchoolId: string): Promise<VideoCallSessionRecord> {
    const [session] = await db
      .select()
      .from(videoCallSessions)
      .where(
        and(eq(videoCallSessions.id, sessionId), eq(videoCallSessions.subSchoolId, subSchoolId)),
      );

    if (!session) throw new AppError('NOT_FOUND', "Session d'appel introuvable", 404);
    return session;
  }

  async create(
    input: CreateSessionDto,
    subSchoolId: string,
    initiatedBy: string,
  ): Promise<VideoCallSessionRecord> {
    requireLivekit();

    if (input.conversationId) {
      await assertInCampus(subSchoolId, { conversationId: input.conversationId });
      await this.assertMember(input.conversationId, initiatedBy);
      const existing = await this.findActiveByConversation(input.conversationId, subSchoolId);
      if (existing) return existing;
    }

    const roomName = `room_${randomUUID()}`;

    const [session] = await db
      .insert(videoCallSessions)
      .values({
        subSchoolId,
        conversationId: input.conversationId ?? null,
        roomName,
        initiatedBy,
        status: 'active',
      })
      .returning();

    return session;
  }

  async join(
    sessionId: string,
    subSchoolId: string,
    userId: string,
    userName: string,
  ): Promise<JoinSessionResult> {
    const video = requireLivekit();
    const session = await this.findById(sessionId, subSchoolId);

    if (session.status !== 'active') {
      throw new AppError('CALL_ENDED', 'Cet appel est terminé', 400);
    }

    if (session.conversationId) await this.assertMember(session.conversationId, userId);

    const [existingParticipant] = await db
      .select()
      .from(videoCallParticipants)
      .where(
        and(
          eq(videoCallParticipants.sessionId, sessionId),
          eq(videoCallParticipants.userId, userId),
          isNull(videoCallParticipants.leftAt),
        ),
      );

    if (!existingParticipant) {
      await db.insert(videoCallParticipants).values({ sessionId, userId });
    }

    const token = new AccessToken(video.apiKey, video.apiSecret, {
      identity: userId,
      name: userName,
    });

    token.addGrant({
      room: session.roomName,
      roomJoin: true,
      canPublish: true,
      canSubscribe: true,
    });

    return {
      token: await token.toJwt(),
      serverUrl: video.url,
      roomName: session.roomName,
      sessionId: session.id,
    };
  }

  async leave(sessionId: string, userId: string): Promise<void> {
    await db
      .update(videoCallParticipants)
      .set({ leftAt: new Date() })
      .where(
        and(
          eq(videoCallParticipants.sessionId, sessionId),
          eq(videoCallParticipants.userId, userId),
          isNull(videoCallParticipants.leftAt),
        ),
      );
  }

  async end(sessionId: string, subSchoolId: string, requesterId: string): Promise<void> {
    const session = await this.findById(sessionId, subSchoolId);

    if (session.initiatedBy !== requesterId) {
      throw new AppError('FORBIDDEN', "Seul l'initiateur peut terminer cet appel", 403);
    }

    await db.transaction(async (tx) => {
      await tx
        .update(videoCallSessions)
        .set({ status: 'ended', endedAt: new Date() })
        .where(eq(videoCallSessions.id, sessionId));

      await tx
        .update(videoCallParticipants)
        .set({ leftAt: new Date() })
        .where(
          and(eq(videoCallParticipants.sessionId, sessionId), isNull(videoCallParticipants.leftAt)),
        );
    });
  }
}
