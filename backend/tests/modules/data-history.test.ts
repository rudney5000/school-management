import request from 'supertest';
import { asc, eq, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import { dataHistory, grades, notifications, syncOutbox, syncSettings } from '@/db/schema';
import { applyCloudChanges } from '@/lib/school-server/apply-cloud-changes';
import { StudentAttendanceService } from '@/modules/attendances/attendances.service';
import { GradesService } from '@/modules/grades/grades.service';
import { SchoolServersService } from '@/modules/school-servers/school-servers.service';
import { pendingChanges } from '@/modules/school-servers/sync-journal';
import { bearer } from '../setup/auth';
import {
  createAcademicPeriod,
  createClass,
  createCourse,
  createStudent,
  createTenant,
  createUser,
  createWorker,
  type Tenant,
} from '../setup/factories';

const app = createApp();
const gradesService = new GradesService();
const attendances = new StudentAttendanceService();

async function person(tenant: Tenant, role: 'director' | 'admin') {
  const worker = await createWorker(tenant.subSchoolId);
  const user = await createUser(role, { workerId: worker.id });
  const token = bearer({
    id: user.id,
    email: user.email ?? undefined,
    role,
    schoolId: tenant.schoolId,
    subSchoolId: tenant.subSchoolId,
  });
  return { user, worker, token, name: `${worker.firstName} ${worker.lastName}` };
}

async function campus() {
  const tenant = await createTenant();
  const director = await person(tenant, 'director');
  const admin = await person(tenant, 'admin');
  const student = await createStudent(tenant.subSchoolId);
  const klass = await createClass(tenant.subSchoolId);
  const course = await createCourse(tenant.subSchoolId);
  const period = await createAcademicPeriod(tenant.subSchoolId);
  const grade = await gradesService.create({
    subSchoolId: tenant.subSchoolId,
    studentId: student.id,
    courseId: course.id,
    classId: klass.id,
    academicPeriodId: period.id,
    gradeType: 'homework',
    score: '9',
    maxScore: '20',
    coefficient: '1',
    gradedBy: director.user.id,
    teacherId: null,
  });
  return { ...tenant, director, admin, student, klass, course, grade };
}
type Campus = Awaited<ReturnType<typeof campus>>;

/** Empties the history the way the test reset does: with the triggers suspended. */
const clearHistory = () =>
  db.transaction(async (tx) => {
    await tx.execute(sql`SET LOCAL session_replication_role = replica`);
    await tx.delete(dataHistory);
  });

const history = () => db.select().from(dataHistory).orderBy(asc(dataHistory.createdAt));
const forWho = (userId: string) =>
  db.select().from(notifications).where(eq(notifications.userId, userId));

describe('the history of grades and attendances (ADR-014)', () => {
  let c: Campus;
  beforeEach(async () => {
    c = await campus();
    await clearHistory();
    await db.delete(notifications);
  });

  it('records who changed a grade, with its value before and after', async () => {
    await gradesService.update(
      c.grade.id,
      c.subSchoolId,
      { score: '12', comment: 'Revu' },
      { gradedBy: c.director.user.id, teacherId: undefined },
    );

    const [entry] = await history();
    expect(entry).toMatchObject({
      action: 'update',
      tableName: 'grades',
      rowId: c.grade.id,
      actorId: c.director.user.id,
      actorName: c.director.name,
      actorRole: 'director',
      before: { score: '9.00', comment: null },
      after: { score: '12.00', comment: 'Revu' },
    });
    expect(entry.subject).toMatchObject({
      studentName: `${c.student.firstName} ${c.student.lastName}`,
      gradeType: 'homework',
    });
  });

  it('records a removal with its author, and keeps the record readable', async () => {
    await gradesService.delete(c.grade.id, c.subSchoolId, c.director.user.id);

    const [entry] = await history();
    expect(entry).toMatchObject({
      action: 'delete',
      actorId: c.director.user.id,
      before: { score: '9.00' },
      after: null,
    });
    expect(await db.select().from(grades)).toEqual([]);
  });

  it('records an attendance created, corrected and removed', async () => {
    const base = { subSchoolId: c.subSchoolId, studentId: c.student.id, date: '2026-11-27' };
    const made = await attendances.create({ ...base, status: 'ABSENT' }, c.admin.user.id);
    await attendances.update(
      made.id,
      c.subSchoolId,
      { status: 'EXCUSED' },
      { recordedBy: c.admin.user.id, teacherId: undefined },
    );
    await attendances.delete(made.id, c.subSchoolId, c.admin.user.id);

    expect((await history()).map((e) => [e.action, e.actorRole])).toEqual([
      ['create', 'admin'],
      ['update', 'admin'],
      ['delete', 'admin'],
    ]);
    expect((await history())[1]).toMatchObject({
      before: { status: 'ABSENT' },
      after: { status: 'EXCUSED' },
      subject: { date: '2026-11-27' },
    });
  });

  it('records nothing for a change of a field it does not follow', async () => {
    await db.update(grades).set({ gradedAt: new Date() }).where(eq(grades.id, c.grade.id));

    expect(await history()).toEqual([]);
  });

  it('cannot be rewritten nor removed', async () => {
    await gradesService.delete(c.grade.id, c.subSchoolId, c.director.user.id);

    await expect(db.update(dataHistory).set({ actorName: 'Autre' })).rejects.toThrow();
    await expect(db.delete(dataHistory)).rejects.toThrow();
    expect(await history()).toHaveLength(1);
  });

  it('warns the director, and tells the admins of the campus and no other', async () => {
    const other = await campus();
    await gradesService.update(
      c.grade.id,
      c.subSchoolId,
      { score: '12' },
      { gradedBy: c.director.user.id, teacherId: undefined },
    );
    await gradesService.update(
      c.grade.id,
      c.subSchoolId,
      { score: '13' },
      { gradedBy: c.director.user.id, teacherId: undefined },
    );

    // Both changes are counted in one unread notification each.
    const told = await forWho(c.admin.user.id);
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({
      type: 'director_change',
      params: { actor: c.director.name, total: '2' },
    });
    const warned = await forWho(c.director.user.id);
    expect(warned).toHaveLength(1);
    expect(warned[0]).toMatchObject({ type: 'director_warning', params: { total: '2' } });
    expect(await forWho(other.admin.user.id)).toEqual([]);
    expect(await forWho(other.director.user.id)).toEqual([]);
  });

  it('is read by the director and the admins of the campus only', async () => {
    await gradesService.delete(c.grade.id, c.subSchoolId, c.director.user.id);
    const other = await campus();
    const read = (token: string) =>
      request(app).get('/api/data-history').set('Authorization', token);

    for (const who of [c.director, c.admin]) {
      const res = await read(who.token).expect(200);
      expect(res.body.data).toMatchObject({ total: 1, data: [{ actorName: c.director.name }] });
    }
    // Another campus sees its own entries only, never this one's.
    const theirs = (await read(other.admin.token).expect(200)).body.data.data;
    expect(theirs.map((e: { rowId: string }) => e.rowId)).toEqual([other.grade.id]);
    const teacher = bearer({
      id: other.director.user.id,
      role: 'teacher',
      schoolId: c.schoolId,
      subSchoolId: c.subSchoolId,
    });
    await read(teacher).expect(403);
  });
});

describe('the history between the cloud and the school (ADR-014)', () => {
  it("is sent up by the school's server and added to the cloud's, once", async () => {
    const c = await campus();
    const servers = new SchoolServersService();
    const { code } = await servers.generateCode(c.subSchoolId, c.admin.user.id);
    const { token } = await servers.activate({ code });
    await clearHistory();
    await db.delete(notifications);
    await db.insert(syncSettings).values({ key: 'outbox', value: 'on' });

    await gradesService.update(
      c.grade.id,
      c.subSchoolId,
      { score: '12' },
      { gradedBy: c.director.user.id, teacherId: undefined },
    );
    const sent = (await db.select().from(syncOutbox).orderBy(asc(syncOutbox.seq))).filter(
      (e) => e.tableName === 'data_history',
    );
    expect(sent).toHaveLength(1);
    // At the school only the director is warned: the administrators hear of it
    // from the cloud, on arrival.
    expect((await db.select().from(notifications)).map((n) => [n.userId, n.type])).toEqual([
      [c.director.user.id, 'director_warning'],
    ]);
    await db.delete(notifications);

    // The cloud: the entry is not there yet.
    await clearHistory();
    await db.delete(syncSettings);
    const push = () =>
      request(app)
        .post('/api/school-servers/sync')
        .set('Authorization', `Server ${token}`)
        .send({
          entries: sent.map((e) => ({
            seq: e.seq,
            table: e.tableName,
            rowId: e.rowId,
            op: e.op,
            row: e.row,
            version: e.version,
          })),
        });
    await push().expect(200);
    await push().expect(200);

    expect(await history()).toHaveLength(1);
    expect((await history())[0]).toMatchObject({ actorName: c.director.name, action: 'update' });
    expect(await forWho(c.admin.user.id)).toHaveLength(1);
    // Warned where they acted, not again when the entry arrives.
    expect(await forWho(c.director.user.id)).toEqual([]);
  });

  it('names the requester and the director who allowed a change asked from outside', async () => {
    const c = await campus();
    const servers = new SchoolServersService();
    const { code } = await servers.generateCode(c.subSchoolId, c.admin.user.id);
    const { serverId } = await servers.activate({ code });
    const asked = await request(app)
      .post('/api/change-requests')
      .set('Authorization', c.admin.token)
      .send({
        tableName: 'grades',
        rowId: c.grade.id,
        changes: { score: 12 },
        reason: 'Erreur de report',
      })
      .expect(201);
    const { changes } = await pendingChanges(serverId);
    // This one database now plays the school's, where the grade changed meanwhile.
    await db.delete((await import('@/db/schema')).changeRequests);
    await db.insert(syncSettings).values({ key: 'outbox', value: 'on' });
    await db.update(grades).set({ score: '15' }).where(eq(grades.id, c.grade.id));
    await applyCloudChanges(c.subSchoolId, changes);
    await clearHistory();

    await request(app)
      .post(`/api/change-requests/${asked.body.data.id}/decision`)
      .set('Authorization', c.director.token)
      .send({ decision: 'apply', currentVersion: 2 })
      .expect(200);

    const [entry] = await history();
    expect(entry).toMatchObject({
      action: 'update',
      actorId: c.admin.user.id,
      actorName: c.admin.name,
      changeRequestId: asked.body.data.id,
      approvedByName: c.director.name,
      before: { score: '15.00' },
      after: { score: '12.00' },
    });
  });
});
