import { mkdtemp, rm } from 'fs/promises';
import { tmpdir } from 'os';
import path from 'path';
import request from 'supertest';
import { asc, eq, sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { env } from '@/config/env';
import { db } from '@/db';
import {
  attachments,
  curricula,
  curriculumClasses,
  notifications,
  reports,
  reportStatusHistory,
  syncJournal,
  syncOutbox,
  syncSettings,
} from '@/db/schema';
import { applyCloudChanges } from '@/lib/school-server/apply-cloud-changes';
import { writeIdentity } from '@/lib/school-server/identity';
import { SyncSender } from '@/lib/school-server/sync-sender';
import { useSyncFiles } from '@/lib/sync/files';
import { exportCampusSnapshot } from '@/modules/school-servers/campus-snapshot';
import { SchoolServersService } from '@/modules/school-servers/school-servers.service';
import { pendingChanges } from '@/modules/school-servers/sync-journal';
import { bearer } from '../setup/auth';
import { cloudFetch } from '../setup/cloud-fetch';
import { MemoryFiles } from '../setup/documents';
import {
  createAdminIn,
  createClass,
  createParent,
  createStudent,
  createTenant,
  createUser,
  createWorker,
  linkParentToStudent,
  type Tenant,
} from '../setup/factories';

const app = createApp();
const servers = new SchoolServersService();
const PDF = new Uint8Array(Buffer.from('%PDF-1.7 programme'));
let schoolFiles: MemoryFiles;
let cloudFiles: MemoryFiles;

beforeEach(() => {
  schoolFiles = new MemoryFiles();
  cloudFiles = new MemoryFiles();
  useSyncFiles(cloudFiles);
});
afterEach(() => useSyncFiles(null));

async function campus() {
  const tenant: Tenant = await createTenant();
  const staff = async (role: 'director' | 'admin') => {
    const worker = await createWorker(tenant.subSchoolId);
    const user = await createUser(role, { workerId: worker.id });
    const token = bearer({
      id: user.id,
      role,
      schoolId: tenant.schoolId,
      subSchoolId: tenant.subSchoolId,
    });
    return { user, token };
  };
  const director = await staff('director');
  const admin = await staff('admin');
  const student = await createStudent(tenant.subSchoolId);
  const klass = await createClass(tenant.subSchoolId);
  const guardian = await createParent(tenant.subSchoolId);
  await linkParentToStudent(guardian.id, student.id);
  const parentUser = await createUser('parent', { parentId: guardian.id });
  const family = bearer({
    id: parentUser.id,
    role: 'parent',
    schoolId: tenant.schoolId,
    subSchoolId: tenant.subSchoolId,
  });
  const { user: root } = await createAdminIn(tenant.subSchoolId);
  const { code } = await servers.generateCode(tenant.subSchoolId, root.id);
  const server = await servers.activate({ code });
  return { tenant, director, admin, student, klass, parentUser, family, server };
}
type Campus = Awaited<ReturnType<typeof campus>>;

const keyFor = (c: Campus, kind = 'curriculums') =>
  `schools/${c.tenant.subSchoolId}/${kind}/${crypto.randomUUID()}/${crypto.randomUUID()}.pdf`;
const sender = (c: Campus) =>
  new SyncSender(
    {
      cloudUrl: 'https://cloud.test',
      serverId: c.server.serverId,
      subSchoolId: c.server.subSchoolId,
      token: c.server.token,
      activatedAt: '2026-11-30T00:00:00.000Z',
    },
    cloudFetch(app),
    schoolFiles,
  );
const push = (c: Campus, entries: (typeof syncOutbox.$inferSelect)[]) =>
  request(app)
    .post('/api/school-servers/sync')
    .set('Authorization', `Server ${c.server.token}`)
    .send({
      entries: entries.map((e) => ({
        seq: e.seq,
        table: e.tableName,
        rowId: e.rowId,
        op: e.op,
        row: e.row,
        version: e.version,
      })),
    });
const outbox = () => db.select().from(syncOutbox).orderBy(asc(syncOutbox.seq));
/** The cloud is this same database, emptied of what the school made, and recording nothing. */
/** A raw statement on this database, with the triggers (and so the guard) suspended. */
const raw = async (statement: ReturnType<typeof sql>) => {
  await db.execute(sql`SET session_replication_role = replica`);
  await db.execute(statement);
  await db.execute(sql`SET session_replication_role = origin`);
};
const cloudWithout = async (...tables: string[]) => {
  await db.delete(syncSettings);
  await db.execute(sql`SET session_replication_role = replica`);
  for (const table of tables) await db.execute(sql`DELETE FROM ${sql.identifier(table)}`);
  await db.execute(sql`SET session_replication_role = origin`);
};

describe('the programmes a school makes go up (ADR-011)', () => {
  let c: Campus;
  beforeEach(async () => {
    c = await campus();
  });

  it('are not written by the cloud any more', async () => {
    await expect(
      db.insert(curricula).values({
        subSchoolId: c.tenant.subSchoolId,
        title: 'Programme',
        type: 'school',
        schoolYear: '2026-2027',
      }),
    ).rejects.toMatchObject({ cause: { code: 'EC001' } });
  });

  it('arrive with their classes and their file, the file first', async () => {
    await db.insert(syncSettings).values({ key: 'outbox', value: 'on' });
    const [programme] = await db
      .insert(curricula)
      .values({
        subSchoolId: c.tenant.subSchoolId,
        title: 'Programme national',
        type: 'national',
        schoolYear: '2026-2027',
        status: 'published',
      })
      .returning();
    await db.insert(curriculumClasses).values({ curriculumId: programme.id, classId: c.klass.id });
    const key = keyFor(c);
    await schoolFiles.put(key, PDF);
    await db.insert(attachments).values({
      attachableType: 'curriculum',
      attachableId: programme.id,
      category: 'curriculum',
      key,
      filename: 'programme.pdf',
      mimeType: 'application/pdf',
      size: PDF.length,
      uploadedBy: c.director.user.id,
    });
    await cloudWithout('attachments', 'curriculum_classes', 'curricula');
    await db.delete(syncJournal);

    expect(await sender(c).runOnce()).toBe('empty');

    expect(await db.select().from(curricula)).toHaveLength(1);
    expect(await db.select().from(curriculumClasses)).toHaveLength(1);
    const [stored] = await db.select().from(attachments);
    expect(stored.key).toBe(key);
    expect(Array.from(await cloudFiles.get(key))).toEqual(Array.from(PDF));
  });
});

describe('the files of attachments between the school and the cloud', () => {
  let c: Campus;
  beforeEach(async () => {
    c = await campus();
  });

  const attach = (key: string, attachableType: 'curriculum' | 'enrollment' = 'curriculum') =>
    db.insert(attachments).values({
      attachableType,
      attachableId: crypto.randomUUID(),
      category: 'other',
      key,
      filename: 'piece.pdf',
      mimeType: 'application/pdf',
      size: PDF.length,
      uploadedBy: c.director.user.id,
    });

  it('stops with the reason when a file is missing at the school', async () => {
    await db.insert(syncSettings).values({ key: 'outbox', value: 'on' });
    await attach(keyFor(c));
    await cloudWithout('attachments');
    await db.delete(syncJournal);
    const s = sender(c);

    expect(await s.runOnce()).toBe('blocked');

    expect((await s.status()).lastError).toContain('manque');
    expect(await db.select().from(attachments)).toEqual([]);
  });

  it('refuses a row whose file did not arrive, and a file of another campus', async () => {
    await db.insert(syncSettings).values({ key: 'outbox', value: 'on' });
    await attach(keyFor(c));
    const entries = await outbox();
    await cloudWithout('attachments');
    const other = await campus();

    const missing = await push(
      c,
      entries.filter((e) => e.tableName === 'attachments'),
    ).expect(409);
    expect(missing.body.error.message).toContain('manque');

    const foreign = `schools/${other.tenant.subSchoolId}/curriculums/${crypto.randomUUID()}/${crypto.randomUUID()}.pdf`;
    await request(app)
      .put(`/api/school-servers/files?key=${encodeURIComponent(foreign)}`)
      .set('Authorization', `Server ${c.server.token}`)
      .set('Content-Type', 'application/pdf')
      .send(Buffer.from(PDF))
      .expect(403);
    expect(await db.select().from(attachments)).toEqual([]);
  });

  it('takes any file of the campus, typed by its name, and an empty one never', async () => {
    const key = `schools/${c.tenant.subSchoolId}/enrollments/${crypto.randomUUID()}/${crypto.randomUUID()}.png`;
    const put = (body: Buffer) =>
      request(app)
        .put(`/api/school-servers/files?key=${encodeURIComponent(key)}`)
        .set('Authorization', `Server ${c.server.token}`)
        .set('Content-Type', 'image/png')
        .send(body);

    await put(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a])).expect(204);
    expect(cloudFiles.objects.has(key)).toBe(true);
    await put(Buffer.alloc(0)).expect(400);

    const bad = `schools/${c.tenant.subSchoolId}/enrollments/${crypto.randomUUID()}/${crypto.randomUUID()}.pdf`;
    await request(app)
      .put(`/api/school-servers/files?key=${encodeURIComponent(bad)}`)
      .set('Authorization', `Server ${c.server.token}`)
      .set('Content-Type', 'application/pdf')
      .send(Buffer.from('not a pdf'))
      .expect(400);
  });

  it('are not written by the cloud for the school’s own records, but chat and payments are free', async () => {
    await expect(attach(keyFor(c), 'enrollment')).rejects.toMatchObject({
      cause: { code: 'EC001' },
    });
    await db.insert(attachments).values({
      attachableType: 'conversation',
      attachableId: crypto.randomUUID(),
      category: 'other',
      key: keyFor(c, 'conversations'),
      filename: 'chat.pdf',
      mimeType: 'application/pdf',
      size: 4,
      uploadedBy: c.director.user.id,
    });
  });
});

describe('a report made in the cloud is handled at the school (ADR-012)', () => {
  let c: Campus;
  beforeEach(async () => {
    c = await campus();
  });
  const report = (token: string, over: Record<string, unknown> = {}) =>
    request(app)
      .post('/api/reports')
      .set('Authorization', token)
      .send({
        category: 'security',
        description: 'Un portail reste ouvert la nuit.',
        isAnonymous: false,
        ...over,
      });

  it('is made by a family even where the school has its server, and queued for it', async () => {
    const made = await report(c.family).expect(201);

    const { changes } = await pendingChanges(c.server.serverId);
    expect(changes.filter((x) => x.table === 'reports').map((x) => x.row.id)).toEqual([
      made.body.data.id,
    ]);
  });

  /** The cloud's report, as it reaches the school, where it is not known yet. */
  async function atSchool() {
    const made = await report(c.family).expect(201);
    const { changes } = await pendingChanges(c.server.serverId);
    await raw(sql`DELETE FROM reports`);
    await db.insert(syncSettings).values({ key: 'outbox', value: 'on' });
    return {
      id: made.body.data.id as string,
      changes: changes.filter((x) => x.table === 'reports'),
    };
  }

  const inboxOf = (userId: string) =>
    db.select().from(notifications).where(eq(notifications.userId, userId));

  it('tells its director and its administrators when it is made, and nobody else', async () => {
    const stranger = await campus();

    await report(c.family, { isAnonymous: true }).expect(201);

    for (const handler of [c.director, c.admin]) {
      const told = await inboxOf(handler.user.id);
      expect(told).toHaveLength(1);
      // Only the kind: nothing of who made it, or what it says.
      expect(told[0]).toMatchObject({ type: 'report_received', params: { category: 'security' } });
    }
    expect(await inboxOf(c.parentUser.id)).toEqual([]);
    expect(await inboxOf(stranger.director.user.id)).toEqual([]);
  });

  it('arrives at the school once, and is not sent back as if the school had made it', async () => {
    const { id, changes } = await atSchool();

    await applyCloudChanges(c.tenant.subSchoolId, changes);
    await applyCloudChanges(c.tenant.subSchoolId, changes);

    const all = await db.select().from(reports);
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ id, status: 'new', reporterId: c.parentUser.id });
    expect(await outbox()).toEqual([]);
  });

  it('tells the school’s director when it arrives, once, however many times it is sent', async () => {
    const { changes } = await atSchool();
    await db.delete(notifications);

    await applyCloudChanges(c.tenant.subSchoolId, changes);
    await applyCloudChanges(c.tenant.subSchoolId, changes);

    for (const handler of [c.director, c.admin]) {
      expect((await inboxOf(handler.user.id)).map((n) => n.type)).toEqual(['report_received']);
    }
  });

  it('is refused to be handled in the cloud, and handled at the school', async () => {
    await atSchool();
    await db.delete(syncSettings);
    const made = await report(c.family).expect(201);

    const refused = await request(app)
      .patch(`/api/reports/${made.body.data.id}/status`)
      .set('Authorization', c.admin.token)
      .send({ status: 'in_review' })
      .expect(409);
    expect(refused.body.error.code).toBe('AT_SCHOOL');
  });

  it('goes back with how it was handled, and nothing of what was reported can be rewritten', async () => {
    const { id, changes } = await atSchool();
    await applyCloudChanges(c.tenant.subSchoolId, changes);
    await request(app)
      .patch(`/api/reports/${id}/status`)
      .set('Authorization', c.admin.token)
      .send({ status: 'resolved', note: 'Portail réparé' })
      .expect(200);
    const sent = (await outbox()).filter(
      (e) => e.tableName === 'reports' || e.tableName === 'report_status_history',
    );
    expect(sent.map((e) => e.tableName)).toContain('report_status_history');
    // The cloud still has it new, as the family made it.
    const original = (await db.select().from(reports))[0];
    await db.delete(syncSettings);
    await raw(
      sql`UPDATE reports SET status = 'new', resolution_note = NULL, resolved_at = NULL, resolved_by_id = NULL`,
    );
    await raw(sql`DELETE FROM report_status_history`);
    // A crafted row that tries to rewrite the report as well.
    const crafted = sent.map((e) =>
      e.tableName === 'reports'
        ? {
            ...e,
            row: { ...(e.row as object), description: 'Réécrit', reporter_id: c.admin.user.id },
          }
        : e,
    );

    await push(c, crafted).expect(200);
    await push(c, crafted).expect(200);

    const [now] = await db.select().from(reports);
    expect(now).toMatchObject({
      status: 'resolved',
      resolutionNote: 'Portail réparé',
      description: original.description,
      reporterId: c.parentUser.id,
    });
    expect(await db.select().from(reportStatusHistory)).toHaveLength(1);
  });

  it('takes in the evidence a family attached, its file first', async () => {
    const { id, changes } = await atSchool();
    await applyCloudChanges(c.tenant.subSchoolId, changes);
    await db.delete(syncSettings);
    const key = keyFor(c, 'reports').replace('/reports/', `/reports/`);
    const attachedKey = `schools/${c.tenant.subSchoolId}/reports/${id}/${crypto.randomUUID()}.pdf`;
    void key;
    await db.insert(attachments).values({
      attachableType: 'report',
      attachableId: id,
      category: 'report_evidence',
      key: attachedKey,
      filename: 'preuve.pdf',
      mimeType: 'application/pdf',
      size: PDF.length,
      uploadedBy: c.parentUser.id,
    });
    const { changes: later } = await pendingChanges(c.server.serverId);
    const evidence = later.filter((x) => x.table === 'attachments');
    expect(evidence).toHaveLength(1);
    await cloudWithout('attachments');
    await db.insert(syncSettings).values({ key: 'outbox', value: 'on' });
    const dir = await mkdtemp(path.join(tmpdir(), 'ecolinga-identity-'));
    const previous = env.SERVER_IDENTITY_FILE;
    (env as { SERVER_IDENTITY_FILE: string }).SERVER_IDENTITY_FILE = path.join(dir, 'id.json');
    await writeIdentity(env.SERVER_IDENTITY_FILE, {
      cloudUrl: 'https://cloud.test',
      serverId: c.server.serverId,
      subSchoolId: c.tenant.subSchoolId,
      token: c.server.token,
      activatedAt: '2026-11-30T00:00:00.000Z',
    });
    const fetched: string[] = [];
    useSyncFiles(schoolFiles);
    try {
      await applyCloudChanges(c.tenant.subSchoolId, evidence, {
        fetchImpl: (async (url: string) => {
          fetched.push(url);
          return new Response(Buffer.from('%PDF-1.7 preuve'));
        }) as typeof fetch,
      });
    } finally {
      (env as { SERVER_IDENTITY_FILE: string }).SERVER_IDENTITY_FILE = previous;
      await rm(dir, { recursive: true, force: true });
    }

    expect(fetched).toHaveLength(1);
    expect(schoolFiles.objects.has(attachedKey)).toBe(true);
    expect(await db.select().from(attachments)).toHaveLength(1);
    expect(await outbox()).toEqual([]);
  });
});

describe('the first export', () => {
  it('carries the programmes, the reports and the attachments of the campus, and no chat file', async () => {
    const c = await campus();
    await db.insert(syncSettings).values({ key: 'outbox', value: 'on' });
    const [programme] = await db
      .insert(curricula)
      .values({
        subSchoolId: c.tenant.subSchoolId,
        title: 'Programme',
        type: 'school',
        schoolYear: '2026-2027',
      })
      .returning();
    await db.insert(attachments).values([
      {
        attachableType: 'curriculum',
        attachableId: programme.id,
        category: 'curriculum',
        key: keyFor(c),
        filename: 'p.pdf',
        mimeType: 'application/pdf',
        size: 4,
        uploadedBy: c.director.user.id,
      },
      {
        attachableType: 'conversation',
        attachableId: crypto.randomUUID(),
        category: 'other',
        key: keyFor(c, 'conversations'),
        filename: 'c.pdf',
        mimeType: 'application/pdf',
        size: 4,
        uploadedBy: c.director.user.id,
      },
    ]);
    await db.delete(syncSettings);

    const snapshot = await exportCampusSnapshot({
      id: c.server.serverId,
      subSchoolId: c.tenant.subSchoolId,
    });

    expect(snapshot.tables.curricula).toHaveLength(1);
    expect(snapshot.tables.attachments).toHaveLength(1);
    expect(snapshot.tables.reports).toEqual([]);
  });
});
