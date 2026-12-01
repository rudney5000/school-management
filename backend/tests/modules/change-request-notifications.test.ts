import request from 'supertest';
import { asc, eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import { changeRequests, grades, notifications, syncOutbox, syncSettings } from '@/db/schema';
import { applyCloudChanges } from '@/lib/school-server/apply-cloud-changes';
import { SchoolServersService } from '@/modules/school-servers/school-servers.service';
import { pendingChanges } from '@/modules/school-servers/sync-journal';
import { bearer } from '../setup/auth';
import {
  createAcademicPeriod,
  createAdminIn,
  createClass,
  createCourse,
  createStudent,
  createTenant,
  createUser,
  createWorker,
  type Tenant,
} from '../setup/factories';

const app = createApp();
const servers = new SchoolServersService();

async function person(tenant: Tenant, role: 'director' | 'admin') {
  const worker = await createWorker(tenant.subSchoolId);
  const user = await createUser(role, { workerId: worker.id });
  const token = bearer({
    id: user.id,
    role,
    schoolId: tenant.schoolId,
    subSchoolId: tenant.subSchoolId,
  });
  return { user, token };
}

async function campus() {
  const tenant = await createTenant();
  const director = await person(tenant, 'director');
  const otherDirector = await person(tenant, 'director');
  const admin = await person(tenant, 'admin');
  const student = await createStudent(tenant.subSchoolId);
  const [grade] = await db
    .insert(grades)
    .values({
      subSchoolId: tenant.subSchoolId,
      studentId: student.id,
      courseId: (await createCourse(tenant.subSchoolId)).id,
      classId: (await createClass(tenant.subSchoolId)).id,
      academicPeriodId: (await createAcademicPeriod(tenant.subSchoolId)).id,
      gradeType: 'homework',
      score: '9',
    })
    .returning();
  const { user: root } = await createAdminIn(tenant.subSchoolId);
  const { code } = await servers.generateCode(tenant.subSchoolId, root.id);
  const server = await servers.activate({ code });
  return { tenant, director, otherDirector, admin, student, grade, server };
}
type Campus = Awaited<ReturnType<typeof campus>>;

const ask = (token: string, c: Campus) =>
  request(app)
    .post('/api/change-requests')
    .set('Authorization', token)
    .send({
      tableName: 'grades',
      rowId: c.grade.id,
      changes: { score: 12 },
      reason: 'Erreur de report',
    })
    .expect(201);
const inbox = (userId: string) =>
  db.select().from(notifications).where(eq(notifications.userId, userId));

describe('telling the director that a request waits for them (ADR-012 point 6)', () => {
  let c: Campus;
  beforeEach(async () => {
    c = await campus();
  });

  /** A request made in the cloud, as it reaches the school, where nobody has heard of it. */
  async function atSchool(token: string, change?: () => Promise<unknown>) {
    const created = await ask(token, c);
    const { changes } = await pendingChanges(c.server.serverId);
    await db.delete(changeRequests);
    await db.delete(notifications);
    await db.insert(syncSettings).values({ key: 'outbox', value: 'on' });
    await change?.();
    return { id: created.body.data.id as string, changes };
  }

  it("tells every director of the campus, and nobody else, of an admin's request", async () => {
    const { changes } = await atSchool(c.admin.token);

    await applyCloudChanges(c.tenant.subSchoolId, changes);

    for (const director of [c.director, c.otherDirector]) {
      const told = await inbox(director.user.id);
      expect(told).toHaveLength(1);
      expect(told[0]).toMatchObject({
        type: 'change_request_waiting',
        params: {
          what: 'grades',
          studentName: `${c.student.firstName} ${c.student.lastName}`,
        },
      });
    }
    expect(await inbox(c.admin.user.id)).toEqual([]);
  });

  it('tells them once, however many times the batch is sent', async () => {
    const { changes } = await atSchool(c.admin.token);

    await applyCloudChanges(c.tenant.subSchoolId, changes);
    await applyCloudChanges(c.tenant.subSchoolId, changes);

    expect(await inbox(c.director.user.id)).toHaveLength(1);
  });

  it('tells them of a request on a record that changed meanwhile', async () => {
    const { changes } = await atSchool(c.admin.token, () =>
      db.update(grades).set({ score: '15' }).where(eq(grades.id, c.grade.id)),
    );

    await applyCloudChanges(c.tenant.subSchoolId, changes);

    expect((await inbox(c.director.user.id)).map((n) => n.type)).toEqual([
      'change_request_waiting',
    ]);
  });

  it('does not trouble them for their own request, which goes through at once', async () => {
    const { changes } = await atSchool(c.director.token);

    await applyCloudChanges(c.tenant.subSchoolId, changes);

    expect((await db.select().from(grades))[0].score).toBe('12.00');
    // They are warned of what they changed (ADR-014), but nothing waits for them.
    const types = async (id: string) => (await inbox(id)).map((n) => n.type);
    expect(await types(c.director.user.id)).toEqual(['director_warning']);
    expect(await types(c.otherDirector.user.id)).toEqual([]);
  });
});

describe('telling whoever asked what the director decided', () => {
  let c: Campus;
  beforeEach(async () => {
    c = await campus();
  });

  /** The director decides at the school; the cloud still has the request pending. */
  async function decidedAtSchool(decision: Record<string, unknown>) {
    const created = await ask(c.admin.token, c);
    const { changes } = await pendingChanges(c.server.serverId);
    await db.delete(changeRequests);
    await db.insert(syncSettings).values({ key: 'outbox', value: 'on' });
    await applyCloudChanges(c.tenant.subSchoolId, changes);
    await db.delete(syncOutbox);
    await request(app)
      .post(`/api/change-requests/${created.body.data.id}/decision`)
      .set('Authorization', c.director.token)
      .send(decision)
      .expect(200);
    const entry = (await db.select().from(syncOutbox).orderBy(asc(syncOutbox.seq))).find(
      (e) => e.tableName === 'change_requests',
    )!;
    // The cloud as it was: pending, and nobody told.
    await db.delete(syncSettings);
    await db
      .update(changeRequests)
      .set({ status: 'pending', decidedAt: null, decidedBy: null, decisionNote: null });
    await db.delete(notifications);
    return entry;
  }
  const push = (entry: Awaited<ReturnType<typeof decidedAtSchool>>) =>
    request(app)
      .post('/api/school-servers/sync')
      .set('Authorization', `Server ${c.server.token}`)
      .send({
        entries: [
          {
            seq: entry.seq,
            table: entry.tableName,
            rowId: entry.rowId,
            op: entry.op,
            row: entry.row,
            version: entry.version,
          },
        ],
      })
      .expect(200);

  it('applied: tells the person once, with the director’s note', async () => {
    const entry = await decidedAtSchool({
      decision: 'apply',
      currentVersion: 1,
      note: 'Copie vue',
    });

    await push(entry);
    await push(entry);

    const told = await inbox(c.admin.user.id);
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({
      type: 'change_request_decided',
      params: { status: 'applied', what: 'grades', note: 'Copie vue' },
    });
  });

  it('rejected: tells the person it was refused', async () => {
    const entry = await decidedAtSchool({ decision: 'reject' });

    await push(entry);

    expect((await inbox(c.admin.user.id))[0]).toMatchObject({
      type: 'change_request_decided',
      params: { status: 'rejected' },
    });
  });
});
