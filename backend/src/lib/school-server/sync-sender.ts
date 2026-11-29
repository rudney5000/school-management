import { and, asc, isNull, isNotNull, lt, lte, sql } from 'drizzle-orm';
import { db } from '@/db';
import { syncOutbox } from '@/db/schema';
import type { ServerIdentity } from './identity';

/** How sending stands, for the connection banner (ADR-010 D6). */
export type SyncState = 'idle' | 'sending' | 'offline' | 'blocked' | 'revoked';

export type SyncStatus = {
  state: SyncState;
  /** Changes waiting to go to the cloud. */
  pending: number;
  lastSuccessAt: string | null;
  /** Why sending stopped or failed last, in the cloud's words when it said. */
  lastError: string | null;
};

/** What one round of sending ended with; decides when the next one comes. */
export type RoundResult = 'empty' | 'offline' | 'blocked' | 'revoked';

const BATCH_SIZE = 500;
const IDLE_MS = 30_000;
const MAX_BACKOFF_MS = 5 * 60_000;
const KEEP_SENT_MS = 30 * 24 * 60 * 60_000;

/**
 * When to try again: soon when all went well, later and later while the cloud
 * cannot be reached (30 s doubling up to 5 min), never on its own once the
 * cloud refused a batch or revoked the server, since retrying changes nothing.
 */
export function nextDelay(result: RoundResult, previousMs: number): number | null {
  if (result === 'blocked' || result === 'revoked') return null;
  if (result === 'offline') return Math.min(Math.max(previousMs * 2, IDLE_MS), MAX_BACKOFF_MS);
  return IDLE_MS;
}

class CloudUnreachable extends Error {}
class CloudRefused extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Sends a school server's outbox to the cloud (ADR-012), in order, in batches,
 * and marks what the cloud confirmed. After an outage it first asks the cloud
 * where it stands, so a batch applied whose answer was lost is not sent again.
 */
export class SyncSender {
  private state: SyncState = 'idle';
  private lastSuccessAt: Date | null = null;
  private lastError: string | null = null;
  private cursorChecked = false;
  private timer: NodeJS.Timeout | null = null;
  private delayMs = 0;

  constructor(
    private readonly identity: ServerIdentity,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  private async call<T>(path: string, init: RequestInit = {}): Promise<T> {
    let response: Response;
    try {
      response = await this.fetchImpl(`${this.identity.cloudUrl}${path}`, {
        ...init,
        headers: {
          ...init.headers,
          Authorization: `Server ${this.identity.token}`,
          'Content-Type': 'application/json',
        },
      });
    } catch (error) {
      throw new CloudUnreachable((error as Error).message);
    }
    const body = (await response.json().catch(() => null)) as {
      data?: T;
      error?: { message?: string };
    } | null;
    if (response.status >= 500) throw new CloudUnreachable(`The cloud answered ${response.status}`);
    if (!response.ok || body?.data === undefined) {
      throw new CloudRefused(
        response.status,
        body?.error?.message ?? `The cloud answered ${response.status}`,
      );
    }
    return body.data;
  }

  /** Marks as sent everything up to what the cloud has applied. */
  private async markSent(acknowledgedSeq: number): Promise<void> {
    await db
      .update(syncOutbox)
      .set({ sentAt: new Date() })
      .where(and(lte(syncOutbox.seq, acknowledgedSeq), isNull(syncOutbox.sentAt)));
  }

  /** One round: send batches until the outbox is empty, or the cloud stops us. */
  async runOnce(): Promise<RoundResult> {
    try {
      if (!this.cursorChecked) {
        const { acknowledgedSeq } = await this.call<{ acknowledgedSeq: number }>(
          '/api/school-servers/sync/cursor',
        );
        await this.markSent(acknowledgedSeq);
        this.cursorChecked = true;
      }

      for (;;) {
        const batch = await db
          .select()
          .from(syncOutbox)
          .where(isNull(syncOutbox.sentAt))
          .orderBy(asc(syncOutbox.seq))
          .limit(BATCH_SIZE);
        if (batch.length === 0) break;

        this.state = 'sending';
        const { acknowledgedSeq } = await this.call<{ acknowledgedSeq: number }>(
          '/api/school-servers/sync',
          {
            method: 'POST',
            body: JSON.stringify({
              entries: batch.map((entry) => ({
                seq: entry.seq,
                table: entry.tableName,
                rowId: entry.rowId,
                op: entry.op,
                row: entry.row,
                version: entry.version,
              })),
            }),
          },
        );
        await this.markSent(acknowledgedSeq);
        this.lastSuccessAt = new Date();
      }

      await db
        .delete(syncOutbox)
        .where(
          and(
            isNotNull(syncOutbox.sentAt),
            lt(syncOutbox.sentAt, new Date(Date.now() - KEEP_SENT_MS)),
          ),
        );
      this.state = 'idle';
      this.lastError = null;
      return 'empty';
    } catch (error) {
      this.lastError = (error as Error).message;
      if (error instanceof CloudUnreachable) {
        // The cloud may have applied a batch whose answer never came back.
        this.cursorChecked = false;
        this.state = 'offline';
        return 'offline';
      }
      if (error instanceof CloudRefused && error.status === 401) {
        this.state = 'revoked';
        return 'revoked';
      }
      this.state = 'blocked';
      return 'blocked';
    }
  }

  /** Sends now and then on its own schedule, until stopped or blocked. */
  start(): void {
    const round = async () => {
      const result = await this.runOnce();
      const delay = nextDelay(result, this.delayMs);
      if (result === 'blocked' || result === 'revoked') {
        console.error(`✗ Sync stopped (${result}): ${this.lastError}`);
      }
      if (delay === null) return;
      this.delayMs = delay;
      this.timer = setTimeout(round, delay);
      this.timer.unref();
    };
    void round();
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  async status(): Promise<SyncStatus> {
    const [{ pending }] = await db
      .select({ pending: sql<number>`count(*)::int` })
      .from(syncOutbox)
      .where(isNull(syncOutbox.sentAt));
    return {
      state: this.state,
      pending,
      lastSuccessAt: this.lastSuccessAt?.toISOString() ?? null,
      lastError: this.lastError,
    };
  }
}

/** The running sender of this school's server, if it has one. */
let current: SyncSender | null = null;
export const currentSyncSender = () => current;
export const setCurrentSyncSender = (sender: SyncSender | null) => {
  current = sender;
};
