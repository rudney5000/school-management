import request from 'supertest';
import { asc, eq, isNull } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import { studentAttendances, syncOutbox, syncSettings } from '@/db/schema';
import { startSchoolSync } from '@/lib/school-server/start-sync';
import { nextDelay, SyncSender } from '@/lib/school-server/sync-sender';
import { bearer } from '../setup/auth';
import { createStudent, createTenant } from '../setup/factories';

type Mode = 'up' | 'down' | 'lose-answer' | 'refuse' | 'revoked';

/** The cloud's sync routes, behaving as the real ones do. */
function fakeCloud() {
  const cloud = {
    mode: 'up' as Mode,
    lastReceived: 0,
    applied: [] as number[],
    posts: 0,
    /** What the server said of its backlog. */
    reports: [] as { pending: number; oldestAt: string | null; byTable: Record<string, number> }[],
    /** Waiting for the school, until it confirms them. */
    changes: [] as {
      seq: number;
      table: string;
      op: 'upsert' | 'delete';
      row: Record<string, unknown>;
    }[],
  };
  const fetchImpl = (async (url: string, init?: RequestInit) => {
    if (cloud.mode === 'down') throw new TypeError('fetch failed');
    if (cloud.mode === 'revoked') {
      return Response.json(
        { error: { message: 'Invalid or revoked server token' } },
        { status: 401 },
      );
    }
    if (url.endsWith('/sync/cursor')) {
      return Response.json({ data: { acknowledgedSeq: cloud.lastReceived } });
    }
    if (url.endsWith('/changes')) return Response.json({ data: { changes: cloud.changes } });
    if (url.endsWith('/changes/ack')) {
      const { seqs } = JSON.parse(String(init?.body)) as { seqs: number[] };
      cloud.changes = cloud.changes.filter((change) => !seqs.includes(change.seq));
      return Response.json({ data: { confirmed: seqs.length } });
    }
    if (url.endsWith('/report')) {
      cloud.reports.push(JSON.parse(String(init?.body)));
      return Response.json({ data: { recorded: true } });
    }
    cloud.posts += 1;
    if (cloud.mode === 'refuse') {
      return Response.json(
        { error: { message: 'Changement refusé : grades appartient à un autre campus' } },
        { status: 403 },
      );
    }
    const { entries } = JSON.parse(String(init?.body)) as { entries: { seq: number }[] };
    // As the real cloud does: every entry is applied, none skipped by number.
    for (const entry of entries) {
      cloud.applied.push(entry.seq);
      cloud.lastReceived = Math.max(cloud.lastReceived, entry.seq);
    }
    // Applied, but the answer never comes back: the connection dropped.
    if (cloud.mode === 'lose-answer') throw new TypeError('socket hang up');
    return Response.json({ data: { acknowledgedSeq: cloud.lastReceived } });
  }) as typeof fetch;
  return { cloud, fetchImpl };
}

const identity = {
  cloudUrl: 'https://cloud.test',
  serverId: '00000000-0000-0000-0000-000000000001',
  subSchoolId: '00000000-0000-0000-0000-000000000002',
  token: 'tok',
  activatedAt: '2026-11-30T00:00:00.000Z',
};

/** `count` roll-call entries made on the school's server, into its outbox. */
async function changes(count: number) {
  const tenant = await createTenant();
  const student = await createStudent(tenant.subSchoolId);
  await db.insert(syncSettings).values({ key: 'outbox', value: 'on' });
  const start = new Date('2026-01-01');
  await db.insert(studentAttendances).values(
    Array.from({ length: count }, (_, i) => ({
      subSchoolId: tenant.subSchoolId,
      studentId: student.id,
      date: new Date(start.getTime() + i * 86_400_000).toISOString().slice(0, 10),
      status: 'PRESENT' as const,
    })),
  );
  // The history written with each change is not what these tests are about.
  await db.delete(syncOutbox).where(eq(syncOutbox.tableName, 'data_history'));
  return (await db.select().from(syncOutbox).orderBy(asc(syncOutbox.seq))).map((e) => e.seq);
}

const unsent = () => db.select().from(syncOutbox).where(isNull(syncOutbox.sentAt));

describe("sending a school server's changes (ADR-012)", () => {
  let cloud: ReturnType<typeof fakeCloud>['cloud'];
  let sender: SyncSender;
  let fakeFetch: typeof fetch;

  beforeEach(() => {
    const fake = fakeCloud();
    cloud = fake.cloud;
    fakeFetch = fake.fetchImpl;
    sender = new SyncSender(identity, fake.fetchImpl);
  });

  it('sends every change, in order, in batches of 500, and marks them sent', async () => {
    const seqs = await changes(501);

    expect(await sender.runOnce()).toBe('empty');

    expect(cloud.posts).toBe(2);
    expect(cloud.applied).toEqual(seqs);
    expect(await unsent()).toEqual([]);
    const status = await sender.status();
    expect(status).toMatchObject({ state: 'idle', pending: 0, lastError: null });
    expect(status.lastSuccessAt).not.toBeNull();
  });

  it("applies and confirms the cloud's changes, and sends back what that wrote", async () => {
    const tenant = await createTenant();
    const student = await createStudent(tenant.subSchoolId);
    const [attendance] = await db
      .insert(studentAttendances)
      .values({
        subSchoolId: tenant.subSchoolId,
        studentId: student.id,
        date: '2026-11-20',
        status: 'ABSENT',
      })
      .returning();
    await db.insert(syncSettings).values({ key: 'outbox', value: 'on' });
    cloud.changes = [
      {
        seq: 7,
        table: 'change_requests',
        op: 'upsert' as const,
        row: {
          id: crypto.randomUUID(),
          sub_school_id: tenant.subSchoolId,
          table_name: 'student_attendances',
          row_id: attendance.id,
          subject: { studentName: 'Élève', courseName: null, date: '2026-11-20' },
          changes: { status: { from: 'ABSENT', to: 'EXCUSED' } },
          base_version: 1,
          reason: 'Certificat reçu',
          status: 'pending',
          requested_by: crypto.randomUUID(),
          requested_by_name: 'La direction',
          requested_by_role: 'director',
          created_at: '2026-11-30T10:00:00',
        },
      },
    ];
    const school = new SyncSender({ ...identity, subSchoolId: tenant.subSchoolId }, fakeFetch);

    expect(await school.runOnce()).toBe('empty');

    expect(cloud.changes).toEqual([]);
    // The corrected attendance, its history and the request's outcome left in this round.
    expect(cloud.applied).toHaveLength(3);
    expect(await unsent()).toEqual([]);
  });

  it("keeps sending the school's changes when the cloud's cannot be applied", async () => {
    cloud.changes = [{ seq: 1, table: 'grades', op: 'upsert', row: {} }];
    await changes(2);

    expect(await sender.runOnce()).toBe('stuck');

    // Nothing confirmed, the reason shown, and another round to come.
    expect(cloud.changes).toHaveLength(1);
    expect(await unsent()).toEqual([]);
    expect((await sender.status()).state).toBe('blocked');
    expect(nextDelay('stuck', 30_000)).toBe(60_000);
  });

  it('tells the cloud what waits here before sending, and that nothing waits after', async () => {
    await changes(3);

    await sender.runOnce();

    const [before, after] = cloud.reports;
    expect(before).toMatchObject({ pending: 3, byTable: { student_attendances: 3 } });
    expect(new Date(before!.oldestAt!).getTime()).toBeLessThanOrEqual(Date.now());
    expect(after).toEqual({ pending: 0, oldestAt: null, byTable: {} });
  });

  it('does not say the same thing again and again', async () => {
    await sender.runOnce();
    await sender.runOnce();
    await sender.runOnce();

    expect(cloud.reports).toEqual([{ pending: 0, oldestAt: null, byTable: {} }]);
  });

  it('says nothing while the cloud is out of reach, and its backlog once it is back', async () => {
    await changes(2);
    cloud.mode = 'down';

    expect(await sender.runOnce()).toBe('offline');
    expect(cloud.reports).toEqual([]);

    cloud.mode = 'up';
    await sender.runOnce();
    expect(cloud.reports[0]).toMatchObject({ pending: 2 });
  });

  it('is not held up by a cloud that cannot take the report', async () => {
    await changes(2);
    const failing = (async (url: string, init?: RequestInit) =>
      url.endsWith('/report')
        ? Response.json({ error: { message: 'no' } }, { status: 500 })
        : fakeFetch(url, init)) as typeof fetch;

    expect(await new SyncSender(identity, failing).runOnce()).toBe('empty');

    expect(cloud.applied).toHaveLength(2);
  });

  it('sends a batch again when its answer was lost', async () => {
    const seqs = await changes(3);
    cloud.mode = 'lose-answer';
    expect(await sender.runOnce()).toBe('offline');
    // The cloud has them, the school does not know yet.
    expect(cloud.applied).toEqual(seqs);
    expect(await unsent()).toHaveLength(3);

    cloud.mode = 'up';
    expect(await sender.runOnce()).toBe('empty');

    // Sent again, and applied again to the same rows: nothing is lost.
    expect(cloud.applied).toEqual([...seqs, ...seqs]);
    expect(await unsent()).toEqual([]);
  });

  it('sends a change numbered below others already sent', async () => {
    const [first] = await changes(2);
    await sender.runOnce();
    // Numbered before, but saved after: its transaction ended last.
    const [late] = await db
      .insert(syncOutbox)
      .values({
        seq: first - 1,
        tableName: 'student_attendances',
        rowId: crypto.randomUUID(),
        op: 'upsert',
        row: {},
        version: 1,
      })
      .returning();

    expect(await sender.runOnce()).toBe('empty');

    expect(cloud.applied.at(-1)).toBe(late.seq);
    expect(await unsent()).toEqual([]);
  });

  it('waits offline, slower and slower, then sends once the cloud is back', async () => {
    await changes(2);
    cloud.mode = 'down';

    expect(await sender.runOnce()).toBe('offline');
    expect(await sender.status()).toMatchObject({ state: 'offline', pending: 2 });

    cloud.mode = 'up';
    expect(await sender.runOnce()).toBe('empty');
    expect(await sender.status()).toMatchObject({ state: 'idle', pending: 0 });
  });

  it('stops on a refused batch, saying why, and on a revoked server', async () => {
    await changes(1);
    cloud.mode = 'refuse';

    expect(await sender.runOnce()).toBe('blocked');
    expect(await sender.status()).toMatchObject({
      state: 'blocked',
      pending: 1,
      lastError: 'Changement refusé : grades appartient à un autre campus',
    });

    const revoked = fakeCloud();
    revoked.cloud.mode = 'revoked';
    expect(await new SyncSender(identity, revoked.fetchImpl).runOnce()).toBe('revoked');
  });

  it('forgets changes the cloud confirmed more than 30 days ago', async () => {
    const [old, recent] = await changes(2);
    await sender.runOnce();
    await db
      .update(syncOutbox)
      .set({ sentAt: new Date(Date.now() - 31 * 86_400_000) })
      .where(eq(syncOutbox.seq, old));

    await sender.runOnce();

    expect((await db.select().from(syncOutbox)).map((e) => e.seq)).toEqual([recent]);
  });
});

describe('when to try again', () => {
  it('soon when all went well, later and later offline, never once refused', () => {
    expect(nextDelay('empty', 0)).toBe(30_000);
    expect(nextDelay('offline', 0)).toBe(30_000);
    expect(nextDelay('offline', 30_000)).toBe(60_000);
    expect(nextDelay('offline', 240_000)).toBe(300_000);
    expect(nextDelay('offline', 300_000)).toBe(300_000);
    expect(nextDelay('empty', 300_000)).toBe(30_000);
    expect(nextDelay('blocked', 30_000)).toBeNull();
    expect(nextDelay('revoked', 30_000)).toBeNull();
  });
});

describe('in the cloud', () => {
  it('starts no sync, and says so to the interface', async () => {
    expect(await startSchoolSync()).toBeNull();

    const tenant = await createTenant();
    const response = await request(createApp())
      .get('/api/sync/status')
      .set(
        'Authorization',
        bearer({
          id: crypto.randomUUID(),
          role: 'teacher',
          schoolId: tenant.schoolId,
          subSchoolId: tenant.subSchoolId,
        }),
      )
      .expect(200);
    expect(response.body.data).toEqual({ enabled: false });
  });
});
