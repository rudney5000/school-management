import { and, asc, inArray, isNull, isNotNull, lt, sql } from 'drizzle-orm';
import { db } from '@/db';
import { syncOutbox } from '@/db/schema';
import type { CloudChange } from '@/modules/school-servers/sync-journal';
import { storage } from '@/config/storage';
import { mimeOfKey, type FileBytes } from '@/lib/sync/files';
import { applyCloudChanges } from './apply-cloud-changes';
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

/**
 * What one round ended with; decides when the next one comes. `stuck`: the
 * school's changes left, but the cloud's could not be taken in.
 */
export type RoundResult = 'empty' | 'offline' | 'stuck' | 'blocked' | 'revoked';

const BATCH_SIZE = 500;
const IDLE_MS = 30_000;
const MAX_BACKOFF_MS = 5 * 60_000;
const KEEP_SENT_MS = 30 * 24 * 60 * 60_000;
/** An unchanged report is sent again after this long, so the cloud sees it is still true. */
const REPORT_REFRESH_MS = 10 * 60_000;

/**
 * When to try again: soon when all went well, later and later while the cloud
 * cannot be reached or its changes cannot be applied (30 s doubling up to
 * 5 min), never on its own once the cloud refused a batch or revoked the
 * server, since retrying changes nothing. Applying is retried: giving up would
 * also stop the school's changes from leaving, which are its backup.
 */
export function nextDelay(result: RoundResult, previousMs: number): number | null {
  if (result === 'blocked' || result === 'revoked') return null;
  if (result === 'offline' || result === 'stuck')
    return Math.min(Math.max(previousMs * 2, IDLE_MS), MAX_BACKOFF_MS);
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
 * Syncs a school's server with the cloud (ADR-012), in both directions, the
 * server always calling. It sends the outbox in order, in batches,
 * and marks as sent exactly the entries of each batch the cloud confirmed.
 * Not "everything up to the last number": a change can get its number before
 * another and be saved after it, and would then never leave. A batch whose
 * answer was lost is simply sent again, which the cloud applies to the same
 * rows. It then fetches what the cloud has for the school, applies it, and
 * confirms it.
 */
export class SyncSender {
  private state: SyncState = 'idle';
  private lastSuccessAt: Date | null = null;
  private lastError: string | null = null;
  private timer: NodeJS.Timeout | null = null;
  private delayMs = 0;
  private lastReport: { key: string; at: number } | null = null;

  constructor(
    private readonly identity: ServerIdentity,
    private readonly fetchImpl: typeof fetch = fetch,
    /** Where this server keeps the files it sends. */
    private readonly files: FileBytes = storage,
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

  /**
   * Sends the files a batch names, before the rows that name them (ADR-012 point
   * 1): a document's frozen PDF, an attachment's file. The cloud refuses a row
   * without its file. The local copy stays. Sending one again changes nothing.
   */
  private async uploadFiles(
    batch: { tableName: string; op: string; row: unknown }[],
  ): Promise<void> {
    for (const entry of batch) {
      if (entry.op !== 'upsert') continue;
      const row = entry.row as { pdf_key?: string; key?: string };
      const key =
        entry.tableName === 'issued_documents'
          ? row.pdf_key
          : entry.tableName === 'attachments'
            ? row.key
            : undefined;
      if (!key) continue;

      let bytes: Uint8Array;
      try {
        bytes = await this.files.get(key);
      } catch {
        throw new CloudRefused(
          0,
          `Le fichier ${key} manque sur ce serveur : la ligne ne peut pas partir`,
        );
      }
      let response: Response;
      try {
        response = await this.fetchImpl(
          `${this.identity.cloudUrl}/api/school-servers/files?key=${encodeURIComponent(key)}`,
          {
            method: 'PUT',
            headers: {
              Authorization: `Server ${this.identity.token}`,
              'Content-Type': mimeOfKey(key),
            },
            body: Buffer.from(bytes),
          },
        );
      } catch (error) {
        throw new CloudUnreachable((error as Error).message);
      }
      if (response.status >= 500) {
        throw new CloudUnreachable(`The cloud answered ${response.status}`);
      }
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        throw new CloudRefused(
          response.status,
          body?.error?.message ?? `The cloud answered ${response.status}`,
        );
      }
    }
  }

  /** Marks as sent the entries of a batch the cloud confirmed, and only those. */
  private async markSent(seqs: number[]): Promise<void> {
    await db.update(syncOutbox).set({ sentAt: new Date() }).where(inArray(syncOutbox.seq, seqs));
  }

  /**
   * Tells the cloud how many changes wait here, which tables they are in and
   * how old the oldest is (ADR-012). Best effort: it never holds up or fails a
   * round, since the cloud may be the very thing out of reach. Not repeated while
   * it says the same thing.
   */
  private async report(): Promise<void> {
    try {
      const rows = await db
        .select({
          table: syncOutbox.tableName,
          count: sql<number>`count(*)::int`,
          oldest: sql<Date | null>`min(${syncOutbox.createdAt})`,
        })
        .from(syncOutbox)
        .where(isNull(syncOutbox.sentAt))
        .groupBy(syncOutbox.tableName);
      const byTable = Object.fromEntries(rows.map((r) => [r.table, r.count]));
      const pending = rows.reduce((sum, r) => sum + r.count, 0);
      const oldest = rows
        .map((r) => (r.oldest ? new Date(r.oldest).getTime() : null))
        .filter((t): t is number => t !== null)
        .sort((a, b) => a - b)[0];
      const oldestAt = oldest === undefined ? null : new Date(oldest).toISOString();

      const key = JSON.stringify({ pending, byTable, oldestAt });
      const now = Date.now();
      if (
        this.lastReport &&
        this.lastReport.key === key &&
        now - this.lastReport.at < REPORT_REFRESH_MS
      ) {
        return;
      }
      await this.call('/api/school-servers/report', {
        method: 'POST',
        body: JSON.stringify({ pending, oldestAt, byTable }),
      });
      this.lastReport = { key, at: now };
    } catch {
      // Told again next round.
    }
  }

  /** Sends batches until the outbox is empty. */
  private async sendOutbox(): Promise<void> {
    for (;;) {
      const batch = await db
        .select()
        .from(syncOutbox)
        .where(isNull(syncOutbox.sentAt))
        .orderBy(asc(syncOutbox.seq))
        .limit(BATCH_SIZE);
      if (batch.length === 0) return;

      this.state = 'sending';
      await this.uploadFiles(batch);
      await this.call<{ acknowledgedSeq: number }>('/api/school-servers/sync', {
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
      });
      await this.markSent(batch.map((entry) => entry.seq));
      this.lastSuccessAt = new Date();
    }
  }

  /**
   * Fetches and applies the cloud's changes until none are left; says whether
   * there were any. Each batch is confirmed once saved here.
   */
  private async receiveChanges(): Promise<boolean> {
    let received = false;
    for (;;) {
      const { changes } = await this.call<{ changes: CloudChange[] }>(
        '/api/school-servers/changes',
      );
      if (changes.length === 0) return received;

      await applyCloudChanges(this.identity.subSchoolId, changes);
      await this.call('/api/school-servers/changes/ack', {
        method: 'POST',
        body: JSON.stringify({ seqs: changes.map((change) => change.seq) }),
      });
      received = true;
      this.lastSuccessAt = new Date();
    }
  }

  /**
   * One round, until both sides are up to date or something stops it. The
   * school's changes leave first, so nothing the cloud sends can hold them
   * back; what applying the cloud's changes wrote leaves in the same round.
   */
  async runOnce(): Promise<RoundResult> {
    // Said first, while the backlog is still there: a round that fails halfway
    // must not leave the cloud believing there is nothing waiting.
    await this.report();
    const result = await this.round();
    if (result !== 'offline' && result !== 'revoked') await this.report();
    return result;
  }

  private async round(): Promise<RoundResult> {
    try {
      await this.sendOutbox();
      try {
        if (await this.receiveChanges()) await this.sendOutbox();
      } catch (error) {
        const revoked = error instanceof CloudRefused && error.status === 401;
        if (error instanceof CloudUnreachable || revoked) throw error;
        this.state = 'blocked';
        this.lastError = (error as Error).message;
        return 'stuck';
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
      if (result === 'stuck' || result === 'blocked' || result === 'revoked') {
        console.error(`✗ Sync ${result}: ${this.lastError}`);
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
