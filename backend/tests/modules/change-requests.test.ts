import request from 'supertest';
import { asc, desc, eq, ne } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import {
  academicPeriods,
  changeRequests,
  dataHistory,
  grades,
  schoolServers,
  studentAttendances,
  syncJournal,
  syncOutbox,
  syncSettings,
} from '@/db/schema';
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

async function signedIn(tenant: Tenant, role: 'director' | 'admin' | 'teacher') {
  const worker = await createWorker(tenant.subSchoolId);
  const user = await createUser(role, { workerId: worker.id });
  const token = bearer({
    id: user.id,
    email: user.email ?? undefined,
    role,
    schoolId: tenant.schoolId,
    subSchoolId: tenant.subSchoolId,
  });
  return { user, worker, token };
}

async function campus() {
  const tenant = await createTenant();
  const subSchoolId = tenant.subSchoolId;
  const { user: admin } = await createAdminIn(subSchoolId);
  const director = await signedIn(tenant, 'director');
  const student = await createStudent(subSchoolId);
  const klass = await createClass(subSchoolId);
  const course = await createCourse(subSchoolId);
  const period = await createAcademicPeriod(subSchoolId);
  const [grade] = await db
    .insert(grades)
    .values({
      subSchoolId,
      studentId: student.id,
      courseId: course.id,
      classId: klass.id,
      academicPeriodId: period.id,
      gradeType: 'homework',
      score: '9',
      comment: 'Saisie à l’école',
    })
    .returning();
  const activate = async () => {
    const { code } = await servers.generateCode(subSchoolId, admin.id);
    return servers.activate({ code });
  };
  return { ...tenant, director, student, grade, activate };
}

type Campus = Awaited<ReturnType<typeof campus>>;

const ask = (token: string, body: Record<string, unknown>) =>
  request(app).post('/api/change-requests').set('Authorization', token).send(body);

const scoreRequest = (c: Campus, score: number) => ({
  tableName: 'grades',
  rowId: c.grade.id,
  changes: { score },
  reason: 'Erreur de report',
});

const decide = (token: string, id: string, body: Record<string, unknown>) =>
  request(app).post(`/api/change-requests/${id}/decision`).set('Authorization', token).send(body);

const gradeNow = async (id: string) => (await db.select().from(grades).where(eq(grades.id, id)))[0];

const requestNow = async (id: string) =>
  (await db.select().from(changeRequests).where(eq(changeRequests.id, id)))[0];

/** The data and the request; the history written with them is checked apart. */
const outbox = () =>
  db
    .select()
    .from(syncOutbox)
    .where(ne(syncOutbox.tableName, 'data_history'))
    .orderBy(asc(syncOutbox.seq));

/**
 * A request made in the cloud, as it reaches the school: this one database then
 * plays the school's, which has no server records and has not seen the request.
 */
async function sentToSchool(c: Campus, body: Record<string, unknown>) {
  const { serverId } = await c.activate();
  const created = await ask(c.director.token, body).expect(201);
  const { changes } = await pendingChanges(serverId);
  await db.delete(changeRequests);
  await db.delete(schoolServers);
  await db.insert(syncSettings).values({ key: 'outbox', value: 'on' });
  return { id: created.body.data.id as string, changes };
}

describe('asking for a change from outside the school (ADR-010 D3)', () => {
  let c: Campus;

  beforeEach(async () => {
    c = await campus();
  });

  it('records the request, changes nothing, and queues it for the server', async () => {
    const { serverId } = await c.activate();

    const res = await ask(c.director.token, scoreRequest(c, 12)).expect(201);

    expect(res.body.data).toMatchObject({
      status: 'pending',
      baseVersion: 1,
      changes: { score: { from: '9.00', to: '12.00' } },
      reason: 'Erreur de report',
      subject: {
        studentName: `${c.student.firstName} ${c.student.lastName}`,
        gradeType: 'homework',
      },
      requestedBy: c.director.user.id,
      requestedByName: `${c.director.worker.firstName} ${c.director.worker.lastName}`,
    });
    expect((await gradeNow(c.grade.id)).score).toBe('9.00');
    const queued = await db.select().from(syncJournal);
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({ serverId, tableName: 'change_requests' });
  });

  it('says whether changes are asked for this campus', async () => {
    const context = () =>
      request(app).get('/api/change-requests/context').set('Authorization', c.director.token);

    expect((await context().expect(200)).body.data).toEqual({
      side: 'cloud',
      serverActive: false,
      relevant: false,
    });
    await c.activate();
    expect((await context()).body.data).toMatchObject({ serverActive: true, relevant: true });
    await db.insert(syncSettings).values({ key: 'outbox', value: 'on' });
    expect((await context()).body.data).toMatchObject({ side: 'school', relevant: true });
  });

  it("lists a student's records to correct, only within the campus", async () => {
    const targets = (token: string) =>
      request(app)
        .get(`/api/change-requests/targets?tableName=grades&studentId=${c.student.id}`)
        .set('Authorization', token);

    const mine = await targets(c.director.token).expect(200);
    expect(mine.body.data).toEqual([
      {
        rowId: c.grade.id,
        subject: expect.objectContaining({
          studentName: `${c.student.firstName} ${c.student.lastName}`,
        }),
        values: {
          score: '9.00',
          maxScore: '20.00',
          coefficient: '1.00',
          comment: 'Saisie à l’école',
        },
      },
    ]);
    const other = await campus();
    expect((await targets(other.director.token).expect(200)).body.data).toEqual([]);
  });

  it('is not for a teacher', async () => {
    // Made before the campus has its own server: the cloud no longer writes accounts then.
    const teacher = await signedIn(c, 'teacher');
    await c.activate();

    await ask(teacher.token, scoreRequest(c, 12)).expect(403);
  });

  it('is refused for a campus without a server: its data is changed directly', async () => {
    await ask(c.director.token, scoreRequest(c, 12)).expect(409);
  });

  it("is refused on the school's own server", async () => {
    await c.activate();
    await db.insert(syncSettings).values({ key: 'outbox', value: 'on' });

    await ask(c.director.token, scoreRequest(c, 12)).expect(409);
  });

  it("cannot reach another campus's data", async () => {
    await c.activate();
    const other = await campus();
    await other.activate();

    await ask(other.director.token, scoreRequest(c, 12)).expect(404);
  });

  it('accepts only the fields that may be asked, with values that fit', async () => {
    await c.activate();

    await ask(c.director.token, {
      ...scoreRequest(c, 12),
      changes: { studentId: crypto.randomUUID() },
    }).expect(400);
    await ask(c.director.token, scoreRequest(c, 5000)).expect(400);
    await ask(c.director.token, scoreRequest(c, 9)).expect(400);
    await ask(c.director.token, { ...scoreRequest(c, 12), reason: '  ' }).expect(400);
    expect(await db.select().from(changeRequests)).toEqual([]);
  });

  it('is sent again to a server that replaces the former one', async () => {
    await c.activate();
    await ask(c.director.token, scoreRequest(c, 12)).expect(201);

    const replacement = await c.activate();

    const { changes } = await pendingChanges(replacement.serverId);
    expect(changes.map((change) => change.table)).toEqual(['change_requests']);
  });
});

describe("a request on the school's server (ADR-012 point 6)", () => {
  let c: Campus;

  beforeEach(async () => {
    c = await campus();
  });

  it('is applied at once when the row has not changed, and both go back up', async () => {
    const sent = await sentToSchool(c, scoreRequest(c, 12));

    await applyCloudChanges(c.subSchoolId, sent.changes);

    expect(await gradeNow(c.grade.id)).toMatchObject({
      score: '12.00',
      version: 2,
      gradedBy: c.director.user.id,
      comment: 'Saisie à l’école',
    });
    expect(await requestNow(sent.id)).toMatchObject({ status: 'applied', decidedBy: null });
    expect((await outbox()).map((e) => [e.tableName, e.rowId])).toEqual([
      ['grades', c.grade.id],
      ['change_requests', sent.id],
    ]);
  });

  it('waits for the director when the row changed at the school meanwhile', async () => {
    const sent = await sentToSchool(c, scoreRequest(c, 12));
    await db.update(grades).set({ score: '15' }).where(eq(grades.id, c.grade.id));

    await applyCloudChanges(c.subSchoolId, sent.changes);

    expect((await gradeNow(c.grade.id)).score).toBe('15.00');
    expect((await requestNow(sent.id)).status).toBe('conflict');

    const listed = await request(app)
      .get('/api/change-requests?status=conflict')
      .set('Authorization', c.director.token)
      .expect(200);
    // The three values the director chooses between.
    expect(listed.body.data[0]).toMatchObject({
      changes: { score: { from: '9.00', to: '12.00' } },
      current: { version: 2, values: { score: '15.00' } },
    });
  });

  it('decides nothing twice when the batch is received again', async () => {
    const sent = await sentToSchool(c, scoreRequest(c, 12));
    await applyCloudChanges(c.subSchoolId, sent.changes);
    await db.update(grades).set({ score: '15' }).where(eq(grades.id, c.grade.id));

    await applyCloudChanges(c.subSchoolId, sent.changes);

    expect((await gradeNow(c.grade.id)).score).toBe('15.00');
    expect((await requestNow(sent.id)).status).toBe('applied');
  });

  it('applies the director’s choice over the school’s value, keeping who and why', async () => {
    const sent = await sentToSchool(c, scoreRequest(c, 12));
    await db.update(grades).set({ score: '15' }).where(eq(grades.id, c.grade.id));
    await applyCloudChanges(c.subSchoolId, sent.changes);

    await decide(c.director.token, sent.id, {
      decision: 'apply',
      currentVersion: 2,
      note: 'La copie fait foi',
    }).expect(200);

    expect((await gradeNow(c.grade.id)).score).toBe('12.00');
    expect(await requestNow(sent.id)).toMatchObject({
      status: 'applied',
      decidedBy: c.director.user.id,
      decisionNote: 'La copie fait foi',
    });
    expect((await outbox()).at(-1)?.row).toMatchObject({ id: sent.id, status: 'applied' });
  });

  it("never goes through by itself on a closed period, even a director's", async () => {
    const sent = await sentToSchool(c, scoreRequest(c, 12));
    await db
      .update(academicPeriods)
      .set({ closedAt: new Date() })
      .where(eq(academicPeriods.id, c.grade.academicPeriodId));

    await applyCloudChanges(c.subSchoolId, sent.changes);

    expect((await gradeNow(c.grade.id)).score).toBe('9.00');
    expect((await requestNow(sent.id)).status).toBe('pending');

    // The director allows it: the reason it was asked with is the correction's.
    await decide(c.director.token, sent.id, { decision: 'apply', currentVersion: 1 }).expect(200);

    expect((await gradeNow(c.grade.id)).score).toBe('12.00');
    const [entry] = await db
      .select()
      .from(dataHistory)
      .where(eq(dataHistory.rowId, c.grade.id))
      .orderBy(desc(dataHistory.createdAt))
      .limit(1);
    expect(entry).toMatchObject({ reason: 'Erreur de report', action: 'update' });
  });

  it("keeps the school's value when the director rejects the request", async () => {
    const sent = await sentToSchool(c, scoreRequest(c, 12));
    await db.update(grades).set({ score: '15' }).where(eq(grades.id, c.grade.id));
    await applyCloudChanges(c.subSchoolId, sent.changes);

    await decide(c.director.token, sent.id, { decision: 'reject' }).expect(200);
    await decide(c.director.token, sent.id, { decision: 'reject' }).expect(409);

    expect((await gradeNow(c.grade.id)).score).toBe('15.00');
    expect((await requestNow(sent.id)).status).toBe('rejected');
  });

  it('refuses to apply over a value the director has not seen', async () => {
    const sent = await sentToSchool(c, scoreRequest(c, 12));
    await db.update(grades).set({ score: '15' }).where(eq(grades.id, c.grade.id));
    await applyCloudChanges(c.subSchoolId, sent.changes);
    await db.update(grades).set({ score: '17' }).where(eq(grades.id, c.grade.id));

    await decide(c.director.token, sent.id, { decision: 'apply', currentVersion: 2 }).expect(409);

    expect((await gradeNow(c.grade.id)).score).toBe('17.00');
    expect((await requestNow(sent.id)).status).toBe('conflict');
  });

  it('can only be rejected once the row is gone', async () => {
    const sent = await sentToSchool(c, scoreRequest(c, 12));
    await db.delete(grades).where(eq(grades.id, c.grade.id));
    await applyCloudChanges(c.subSchoolId, sent.changes);
    expect((await requestNow(sent.id)).status).toBe('conflict');

    await decide(c.director.token, sent.id, { decision: 'apply', currentVersion: 1 }).expect(409);
    await decide(c.director.token, sent.id, { decision: 'reject' }).expect(200);
  });

  it('is settled by the director only, on the school’s server only', async () => {
    const sent = await sentToSchool(c, scoreRequest(c, 12));
    await db.update(grades).set({ score: '15' }).where(eq(grades.id, c.grade.id));
    await applyCloudChanges(c.subSchoolId, sent.changes);
    const admin = await signedIn(c, 'admin');

    await decide(admin.token, sent.id, { decision: 'reject' }).expect(403);
    await db.delete(syncSettings);
    await decide(c.director.token, sent.id, { decision: 'reject' }).expect(409);
  });

  it('changes an attendance the same way', async () => {
    const [attendance] = await db
      .insert(studentAttendances)
      .values({
        subSchoolId: c.subSchoolId,
        studentId: c.student.id,
        date: '2026-11-20',
        status: 'ABSENT',
      })
      .returning();
    const sent = await sentToSchool(c, {
      tableName: 'student_attendances',
      rowId: attendance.id,
      changes: { status: 'EXCUSED', reason: 'Certificat médical' },
      reason: 'Certificat reçu',
    });

    await applyCloudChanges(c.subSchoolId, sent.changes);

    const [after] = await db
      .select()
      .from(studentAttendances)
      .where(eq(studentAttendances.id, attendance.id));
    expect(after).toMatchObject({
      status: 'EXCUSED',
      reason: 'Certificat médical',
      version: 2,
    });
  });
});

describe("the school's decision back in the cloud", () => {
  let c: Campus;
  let token: string;
  let id: string;
  let changes: unknown;
  let subject: unknown;

  beforeEach(async () => {
    c = await campus();
    token = (await c.activate()).token;
    const created = (await ask(c.director.token, scoreRequest(c, 12)).expect(201)).body.data;
    ({ id, changes, subject } = created);
  });

  /** The request as the school's outbox would send it, changed by `over`. */
  function push(over: Record<string, unknown>, op = 'upsert') {
    const row = {
      id,
      sub_school_id: c.subSchoolId,
      table_name: 'grades',
      row_id: c.grade.id,
      changes,
      subject,
      base_version: 1,
      reason: 'Erreur de report',
      status: 'applied',
      requested_by: c.director.user.id,
      requested_by_name: 'x',
      requested_by_role: 'director',
      created_at: '2026-11-30T10:00:00',
      decided_by: null,
      decided_by_name: null,
      decided_at: '2026-11-30T11:00:00',
      decision_note: null,
      ...over,
    };
    return request(app)
      .post('/api/school-servers/sync')
      .set('Authorization', `Server ${token}`)
      .send({
        entries: [{ seq: 1, table: 'change_requests', rowId: row.id, op, row, version: 1 }],
      });
  }

  it('records what became of the request', async () => {
    await push({ status: 'rejected', decision_note: 'Déjà corrigée' }).expect(200);

    expect(await requestNow(id)).toMatchObject({
      status: 'rejected',
      decisionNote: 'Déjà corrigée',
    });
  });

  it('cannot rewrite who asked for what, create a request, or remove one', async () => {
    const before = await requestNow(id);

    await push({ requested_by_name: 'Quelqu’un', reason: 'Autre', changes: {} }).expect(200);
    await push({ id: crypto.randomUUID() }).expect(200);
    await push({}, 'delete').expect(200);

    const all = await db.select().from(changeRequests);
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({
      requestedByName: before.requestedByName,
      reason: before.reason,
      changes: before.changes,
    });
  });

  it("is refused from another campus's server", async () => {
    const other = await campus();
    token = (await other.activate()).token;

    await push({}).expect(403);

    expect((await requestNow(id)).status).toBe('pending');
  });
});
