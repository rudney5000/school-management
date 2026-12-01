import request from 'supertest';
import { and, asc, eq, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import {
  documentRequests,
  issuedDocuments,
  notifications,
  syncOutbox,
  syncSettings,
} from '@/db/schema';
import { applyCloudChanges } from '@/lib/school-server/apply-cloud-changes';
import { SyncSender } from '@/lib/school-server/sync-sender';
import { useSyncFiles } from '@/lib/sync/files';
import { configureDocuments } from '@/modules/documents/documents.module';
import { SchoolServersService } from '@/modules/school-servers/school-servers.service';
import { pendingChanges } from '@/modules/school-servers/sync-journal';
import { bearer } from '../setup/auth';
import { cloudFetch } from '../setup/cloud-fetch';
import { MemoryFiles, classWithGrades, issueBody, publishedStarter } from '../setup/documents';
import {
  createAdminIn,
  createParent,
  createTenant,
  createUser,
  createWorker,
  linkParentToStudent,
  type Tenant,
} from '../setup/factories';

const app = createApp();
const servers = new SchoolServersService();
let schoolFiles: MemoryFiles;
let cloudFiles: MemoryFiles;

beforeEach(() => {
  schoolFiles = new MemoryFiles();
  cloudFiles = new MemoryFiles();
  configureDocuments({ files: schoolFiles, verifyBaseUrl: 'https://app.example.org' });
  useSyncFiles(cloudFiles);
});
afterEach(() => useSyncFiles(null));
afterAll(() => configureDocuments({}));

async function campus() {
  const tenant: Tenant = await createTenant();
  const staff = async (role: 'director' | 'secretary') => {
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
  const secretary = await staff('secretary');
  const templateId = (await publishedStarter(director.token)).id;
  const data = await classWithGrades(tenant);
  const child = data.students[0]!;
  const guardian = await createParent(tenant.subSchoolId);
  await linkParentToStudent(guardian.id, child.id);
  const parentUser = await createUser('parent', { parentId: guardian.id });
  const family = bearer({
    id: parentUser.id,
    role: 'parent',
    schoolId: tenant.schoolId,
    subSchoolId: tenant.subSchoolId,
  });
  await request(app)
    .put(`/api/document-requests/templates/${templateId}?subSchoolId=${tenant.subSchoolId}`)
    .set('Authorization', director.token)
    .send({ requestable: true })
    .expect(200);
  const { user: admin } = await createAdminIn(tenant.subSchoolId);
  const { code } = await servers.generateCode(tenant.subSchoolId, admin.id);
  const server = await servers.activate({ code });
  return { tenant, director, secretary, family, parentUser, templateId, data, child, server };
}
type Campus = Awaited<ReturnType<typeof campus>>;

const ask = async (c: Campus) =>
  (
    await request(app)
      .post('/api/document-requests/mine')
      .set('Authorization', c.family)
      .send({ studentId: c.child.id, templateId: c.templateId, academicPeriodId: c.data.period.id })
      .expect(201)
  ).body.data.id as string;
const requestRow = async (id: string) =>
  (await db.select().from(documentRequests).where(eq(documentRequests.id, id)))[0];
const inboxOf = (userId: string) =>
  db.select().from(notifications).where(eq(notifications.userId, userId));

describe("a family's request goes down to the school (ADR-012)", () => {
  let c: Campus;
  beforeEach(async () => {
    c = await campus();
  });

  /**
   * The request as the cloud's journal gives it, then this one database plays the
   * school: it has not got the request, and its staff have not heard of it.
   */
  async function atSchool(id: string) {
    const { changes } = await pendingChanges(c.server.serverId);
    const mine = changes.filter((change) => change.table === 'document_requests');
    await db.delete(documentRequests);
    await db.delete(notifications);
    await db.insert(syncSettings).values({ key: 'outbox', value: 'on' });
    return { mine, id };
  }

  it('queues a new request for its campus, and the family’s cancellation', async () => {
    const id = await ask(c);
    await request(app)
      .post(`/api/document-requests/mine/${id}/cancel`)
      .set('Authorization', c.family)
      .expect(200);

    const { changes } = await pendingChanges(c.server.serverId);
    const queued = changes.filter((change) => change.table === 'document_requests');
    expect(queued.map((change) => change.row.status)).toEqual(['pending', 'cancelled']);
  });

  it('arrives pending, tells the school’s staff, and does not go back up', async () => {
    const { mine } = await atSchool(await ask(c));

    await applyCloudChanges(c.tenant.subSchoolId, mine.slice(0, 1));

    const [arrived] = await db.select().from(documentRequests);
    expect(arrived).toMatchObject({ status: 'pending', studentId: c.child.id });
    expect((await inboxOf(c.director.user.id)).map((n) => n.type)).toEqual(['document_requested']);
    expect((await inboxOf(c.secretary.user.id)).length).toBe(1);
    expect(await db.select().from(syncOutbox)).toEqual([]);
  });

  it('takes in the same request twice without telling twice', async () => {
    const { mine } = await atSchool(await ask(c));

    await applyCloudChanges(c.tenant.subSchoolId, mine.slice(0, 1));
    await applyCloudChanges(c.tenant.subSchoolId, mine.slice(0, 1));

    expect(await db.select().from(documentRequests)).toHaveLength(1);
    expect(await inboxOf(c.director.user.id)).toHaveLength(1);
  });

  it('cancels a request nobody has begun to answer', async () => {
    const id = await ask(c);
    await request(app)
      .post(`/api/document-requests/mine/${id}/cancel`)
      .set('Authorization', c.family)
      .expect(200);
    const { mine } = await atSchool(id);

    await applyCloudChanges(c.tenant.subSchoolId, mine);

    expect((await requestRow(id)).status).toBe('cancelled');
    expect(await db.select().from(syncOutbox)).toEqual([]);
  });

  it('keeps a request the school is answering, or has answered, whatever the family did', async () => {
    const id = await ask(c);
    await request(app)
      .post(`/api/document-requests/mine/${id}/cancel`)
      .set('Authorization', c.family)
      .expect(200);
    const { mine } = await atSchool(id);
    const [pending] = mine;
    await applyCloudChanges(c.tenant.subSchoolId, [pending]);
    await db
      .update(documentRequests)
      .set({ claimedAt: new Date() })
      .where(eq(documentRequests.id, id));

    await applyCloudChanges(c.tenant.subSchoolId, mine);
    expect((await requestRow(id)).status).toBe('pending');

    await db.update(documentRequests).set({ claimedAt: null, status: 'rejected' });
    await applyCloudChanges(c.tenant.subSchoolId, mine);
    expect((await requestRow(id)).status).toBe('rejected');
  });

  it("refuses another campus's request", async () => {
    const { mine } = await atSchool(await ask(c));
    const other = await createTenant();

    await expect(applyCloudChanges(other.subSchoolId, mine)).rejects.toThrow('another campus');
  });

  it('is answered at the school only: the cloud refuses to refuse or to issue for it', async () => {
    const id = await ask(c);

    await request(app)
      .post(`/api/document-requests/${id}/reject`)
      .set('Authorization', c.director.token)
      .send({ reason: 'Non' })
      .expect(409)
      .expect((res) => expect(res.body.error.code).toBe('AT_SCHOOL'));
    await request(app)
      .post('/api/documents/issued')
      .set('Authorization', c.director.token)
      .send({ ...issueBody(c.data), templateId: c.templateId, requestId: id })
      .expect(409);
    expect((await requestRow(id)).status).toBe('pending');
  });
});

describe("the school's answer goes up to the family (ADR-012)", () => {
  let c: Campus;
  beforeEach(async () => {
    c = await campus();
  });
  const sender = () =>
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

  /** The request arrives, the school answers it, then the cloud is put back as it was. */
  async function answeredAtSchool(how: 'issue' | 'reject') {
    const id = await ask(c);
    const { changes } = await pendingChanges(c.server.serverId);
    await db.insert(syncSettings).values({ key: 'outbox', value: 'on' });
    await db.delete(syncOutbox);
    if (how === 'issue') {
      await request(app)
        .post('/api/documents/issued')
        .set('Authorization', c.director.token)
        .send({ ...issueBody(c.data), templateId: c.templateId, requestId: id })
        .expect(201);
    } else {
      await request(app)
        .post(`/api/document-requests/${id}/reject`)
        .set('Authorization', c.director.token)
        .send({ reason: 'Dossier incomplet' })
        .expect(200);
    }
    const answered = await requestRow(id);
    // The cloud still has it pending, and the family has heard nothing.
    await db.delete(syncSettings);
    await db.update(documentRequests).set({ status: 'pending', issuedDocumentId: null });
    await db.delete(notifications);
    if (how === 'issue') {
      await db.execute(sql`SET session_replication_role = replica`);
      await db.execute(sql`DELETE FROM issued_documents`);
      await db.execute(sql`SET session_replication_role = origin`);
    }
    return { id, answered, changes };
  }

  it('issued: the document and the answer arrive, and the family is told once', async () => {
    const { id, answered } = await answeredAtSchool('issue');

    expect(await sender().runOnce()).toBe('empty');

    const now = await requestRow(id);
    expect(now).toMatchObject({ status: 'issued', issuedDocumentId: answered.issuedDocumentId });
    expect(await db.select().from(issuedDocuments)).toHaveLength(1);
    const told = await inboxOf(c.parentUser.id);
    expect(told.map((n) => n.type)).toEqual(['document_ready']);

    // Sent again: the same, and nobody is told twice.
    await db.update(syncOutbox).set({ sentAt: null });
    expect(await sender().runOnce()).toBe('empty');
    expect(await inboxOf(c.parentUser.id)).toHaveLength(1);
  });

  it('refused: the reason arrives with the answer', async () => {
    const { id } = await answeredAtSchool('reject');

    expect(await sender().runOnce()).toBe('empty');

    expect(await requestRow(id)).toMatchObject({
      status: 'rejected',
      rejectionReason: 'Dossier incomplet',
    });
    expect((await inboxOf(c.parentUser.id))[0]).toMatchObject({
      type: 'document_refused',
      params: { reason: 'Dossier incomplet' },
    });
  });

  it('wins over a cancellation the family made meanwhile', async () => {
    const { id } = await answeredAtSchool('reject');
    await db
      .update(documentRequests)
      .set({ status: 'cancelled' })
      .where(and(eq(documentRequests.id, id)));

    await sender().runOnce();

    expect((await requestRow(id)).status).toBe('rejected');
  });

  it('never lets a server create a request, change who asked, or remove one', async () => {
    const id = await ask(c);
    const before = await requestRow(id);
    const snake = (row: typeof before) => ({
      id: row.id,
      sub_school_id: row.subSchoolId,
      student_id: row.studentId,
      template_id: row.templateId,
      academic_period_id: row.academicPeriodId,
      note: row.note,
      status: 'rejected',
      requested_by: crypto.randomUUID(),
      created_at: '2026-11-30T10:00:00',
      claimed_at: null,
      handled_by: null,
      handled_at: '2026-11-30T11:00:00',
      rejection_reason: 'Refusée',
      issued_document_id: null,
    });
    const push = (entries: unknown[]) =>
      request(app)
        .post('/api/school-servers/sync')
        .set('Authorization', `Server ${c.server.token}`)
        .send({ entries });
    const stranger = crypto.randomUUID();
    const send = (seq: number, rowId: string, op: string, row: Record<string, unknown>) =>
      push([{ seq, table: 'document_requests', rowId, op, row, version: 1 }]).expect(200);

    await send(1, stranger, 'upsert', { ...snake(before), id: stranger });
    await send(2, id, 'delete', snake(before));
    await send(3, id, 'upsert', snake(before));

    const all = await db.select().from(documentRequests).orderBy(asc(documentRequests.createdAt));
    expect(all).toHaveLength(1);
    // Only the decision was taken: who asked is the family's account.
    expect(all[0]).toMatchObject({ status: 'rejected', requestedBy: before.requestedBy });
  });
});
