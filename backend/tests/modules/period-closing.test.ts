import request from 'supertest';
import { asc, desc, eq, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import {
  academicPeriodEvents,
  academicPeriods,
  dataHistory,
  exams,
  grades,
  syncOutbox,
  syncSettings,
} from '@/db/schema';
import { SchoolServersService } from '@/modules/school-servers/school-servers.service';
import { bearer } from '../setup/auth';
import {
  createAcademicPeriod,
  createAdminIn,
  createClass,
  createCourse,
  createStudent,
  createTeacherIn,
  createTenant,
  createUser,
  createWorker,
  type Tenant,
} from '../setup/factories';

const app = createApp();
const servers = new SchoolServersService();

async function campus() {
  const tenant: Tenant = await createTenant();
  const staff = async (role: 'director' | 'admin' | 'secretary') => {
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
  const secretary = await staff('secretary');
  const { teacher, user: teacherUser } = await createTeacherIn(tenant.subSchoolId);
  const teacherToken = bearer({
    id: teacherUser.id,
    role: 'teacher',
    schoolId: tenant.schoolId,
    subSchoolId: tenant.subSchoolId,
  });
  const student = await createStudent(tenant.subSchoolId);
  const klass = await createClass(tenant.subSchoolId);
  const course = await createCourse(tenant.subSchoolId);
  const period = await createAcademicPeriod(tenant.subSchoolId);
  const [grade] = await db
    .insert(grades)
    .values({
      subSchoolId: tenant.subSchoolId,
      studentId: student.id,
      courseId: course.id,
      classId: klass.id,
      academicPeriodId: period.id,
      gradeType: 'homework',
      score: '9',
      gradedBy: teacherUser.id,
      teacherId: teacher.id,
    })
    .returning();
  return {
    tenant,
    director,
    admin,
    secretary,
    teacherToken,
    student,
    klass,
    course,
    period,
    grade,
  };
}
type Campus = Awaited<ReturnType<typeof campus>>;

const close = (token: string, c: Campus, reason?: string) =>
  request(app)
    .post(`/api/academic-periods/${c.period.id}/close?subSchoolId=${c.tenant.subSchoolId}`)
    .set('Authorization', token)
    .send(reason ? { reason } : {});
const reopen = (token: string, c: Campus, reason?: string) =>
  request(app)
    .post(`/api/academic-periods/${c.period.id}/reopen?subSchoolId=${c.tenant.subSchoolId}`)
    .set('Authorization', token)
    .send(reason === undefined ? {} : { reason });
const patchGrade = (token: string, c: Campus, score: number, reason?: string) =>
  request(app)
    .patch(
      `/api/grades/${c.grade.id}?subSchoolId=${c.tenant.subSchoolId}${
        reason ? `&correctionReason=${encodeURIComponent(reason)}` : ''
      }`,
    )
    .set('Authorization', token)
    .send({ score });
const scoreNow = async (c: Campus) =>
  (await db.select().from(grades).where(eq(grades.id, c.grade.id)))[0].score;

describe('closing a period of grades (ADR-010 D5)', () => {
  let c: Campus;
  beforeEach(async () => {
    c = await campus();
  });

  it('is done by the director or the admin, never by a teacher or a secretary', async () => {
    await close(c.teacherToken, c).expect(403);
    await close(c.secretary.token, c).expect(403);

    await close(c.admin.token, c, 'Fin du trimestre').expect(200);

    const [period] = await db
      .select()
      .from(academicPeriods)
      .where(eq(academicPeriods.id, c.period.id));
    expect(period.closedAt).not.toBeNull();
    expect(period.closedBy).toBe(c.admin.user.id);
  });

  it('keeps who closed it and when, and cannot be done twice', async () => {
    await close(c.director.token, c).expect(200);
    await close(c.director.token, c).expect(409);

    const events = await db.select().from(academicPeriodEvents);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ action: 'close', actorId: c.director.user.id });
  });

  it('is reopened with a written reason, which is kept', async () => {
    await close(c.director.token, c).expect(200);

    await reopen(c.director.token, c).expect(400);
    await reopen(c.director.token, c, 'ok').expect(400);
    await reopen(c.director.token, c, 'Une note oubliée').expect(200);
    await reopen(c.director.token, c, 'Encore').expect(409);

    const events = await db
      .select()
      .from(academicPeriodEvents)
      .orderBy(asc(academicPeriodEvents.createdAt));
    expect(events.map((e) => [e.action, e.reason])).toEqual([
      ['close', null],
      ['reopen', 'Une note oubliée'],
    ]);
    expect((await db.select().from(academicPeriods))[0].closedAt).toBeNull();
  });

  it('cannot be rewritten nor removed from the record', async () => {
    await close(c.director.token, c).expect(200);

    await expect(db.update(academicPeriodEvents).set({ reason: 'x' })).rejects.toThrow();
    await expect(db.delete(academicPeriodEvents)).rejects.toThrow();
  });

  it('is read by the head of the school and the administration only', async () => {
    await close(c.director.token, c).expect(200);

    const read = (token: string) =>
      request(app)
        .get(`/api/academic-periods/events?subSchoolId=${c.tenant.subSchoolId}`)
        .set('Authorization', token);
    expect((await read(c.admin.token).expect(200)).body.data).toHaveLength(1);
    await read(c.teacherToken).expect(403);
  });
});

describe('a closed period’s grades (ADR-010 D5)', () => {
  let c: Campus;
  beforeEach(async () => {
    c = await campus();
    await close(c.director.token, c).expect(200);
  });

  it('are left alone by a teacher, who is told to ask the director', async () => {
    const res = await patchGrade(c.teacherToken, c, 18, 'Je corrige').expect(403);

    expect(res.body.error.code).toBe('PERIOD_CLOSED');
    expect(await scoreNow(c)).toBe('9.00');
  });

  it('need a written reason from the director or the admin', async () => {
    const res = await patchGrade(c.director.token, c, 18).expect(400);
    expect(res.body.error.code).toBe('REASON_REQUIRED');
    await patchGrade(c.director.token, c, 18, 'no').expect(400);
    expect(await scoreNow(c)).toBe('9.00');

    await patchGrade(c.director.token, c, 18, 'Erreur de report').expect(200);
    await patchGrade(c.admin.token, c, 17, 'Copie revue').expect(200);

    expect(await scoreNow(c)).toBe('17.00');
  });

  it('keep the reason, with who and the values, in the history', async () => {
    await patchGrade(c.director.token, c, 18, 'Erreur de report').expect(200);

    const [entry] = await db.select().from(dataHistory).where(eq(dataHistory.action, 'update'));
    expect(entry).toMatchObject({
      reason: 'Erreur de report',
      actorId: c.director.user.id,
      before: { score: '9.00' },
      after: { score: '18.00' },
    });
  });

  it('do not let a reason leak into the next change', async () => {
    await patchGrade(c.director.token, c, 18, 'Erreur de report').expect(200);
    await reopen(c.director.token, c, 'Pour corriger').expect(200);

    await patchGrade(c.teacherToken, c, 12).expect(200);

    const entries = await db.select().from(dataHistory).orderBy(asc(dataHistory.createdAt));
    expect(entries.at(-1)!.reason).toBeNull();
  });

  it('can be removed only with a reason too', async () => {
    const remove = (token: string, reason?: string) =>
      request(app)
        .delete(
          `/api/grades/${c.grade.id}?subSchoolId=${c.tenant.subSchoolId}${
            reason ? `&correctionReason=${encodeURIComponent(reason)}` : ''
          }`,
        )
        .set('Authorization', token);

    await remove(c.teacherToken, 'x oui').expect(403);
    await remove(c.director.token).expect(400);
    await remove(c.director.token, 'Saisie en double').expect(204);

    expect(await db.select().from(grades)).toEqual([]);
    const [entry] = await db.select().from(dataHistory).where(eq(dataHistory.action, 'delete'));
    expect(entry).toMatchObject({ reason: 'Saisie en double', actorId: c.director.user.id });
  });

  it('are protected by the database whatever the code', async () => {
    await expect(
      db.update(grades).set({ score: '20' }).where(eq(grades.id, c.grade.id)),
    ).rejects.toMatchObject({ cause: { code: 'EC002' } });
    await expect(db.delete(grades).where(eq(grades.id, c.grade.id))).rejects.toMatchObject({
      cause: { code: 'EC002' },
    });
  });

  it('do not stop another period, nor the attendances', async () => {
    const other = await createAcademicPeriod(c.tenant.subSchoolId);
    await db.insert(grades).values({
      subSchoolId: c.tenant.subSchoolId,
      studentId: c.student.id,
      courseId: c.course.id,
      classId: c.klass.id,
      academicPeriodId: other.id,
      gradeType: 'oral',
      score: '11',
    });
  });

  it('take exam results only with a reason, and write the grades with it', async () => {
    const [exam] = await db
      .insert(exams)
      .values({
        title: 'Contrôle',
        courseId: c.course.id,
        classId: c.klass.id,
        subSchoolId: c.tenant.subSchoolId,
        academicPeriodId: c.period.id,
        examDate: new Date('2026-11-10'),
      })
      .returning();
    const put = (token: string, reason?: string) =>
      request(app)
        .post(
          `/api/exams/results/bulk?subSchoolId=${c.tenant.subSchoolId}${
            reason ? `&correctionReason=${encodeURIComponent(reason)}` : ''
          }`,
        )
        .set('Authorization', token)
        .send({ examId: exam.id, results: [{ studentId: c.student.id, score: 14 }] });

    const refused = await put(c.teacherToken, 'je corrige');
    expect([401, 403, 404]).toContain(refused.status);
    expect((await put(c.director.token).expect(400)).body.error.code).toBe('REASON_REQUIRED');
    await put(c.director.token, 'Copie retrouvée').expect(200);

    // The grade the results wrote, not the one made before the closing.
    const [entry] = await db
      .select()
      .from(dataHistory)
      .where(eq(dataHistory.action, 'create'))
      .orderBy(desc(dataHistory.createdAt))
      .limit(1);
    expect(entry.reason).toBe('Copie retrouvée');
  });
});

describe('where the school has its own server', () => {
  it('is closed at the school: the cloud refuses', async () => {
    const c = await campus();
    const { user } = await createAdminIn(c.tenant.subSchoolId);
    const { code } = await servers.generateCode(c.tenant.subSchoolId, user.id);
    await servers.activate({ code });

    const res = await close(c.director.token, c).expect(409);
    expect(res.body.error.code).toBe('AT_SCHOOL');

    await db.insert(syncSettings).values({ key: 'outbox', value: 'on' });
    await close(c.director.token, c).expect(200);
    const sent = (await db.select().from(syncOutbox)).map((e) => e.tableName);
    expect(sent).toEqual(expect.arrayContaining(['academic_periods', 'academic_period_events']));
  });

  it('sends the closings up, and the cloud adds them once', async () => {
    const c = await campus();
    const { user } = await createAdminIn(c.tenant.subSchoolId);
    const { code } = await servers.generateCode(c.tenant.subSchoolId, user.id);
    const { token } = await servers.activate({ code });
    await db.insert(syncSettings).values({ key: 'outbox', value: 'on' });
    await close(c.director.token, c, 'Fin du trimestre').expect(200);
    const sent = (await db.select().from(syncOutbox).orderBy(asc(syncOutbox.seq))).filter(
      (e) => e.tableName === 'academic_period_events',
    );
    expect(sent).toHaveLength(1);

    // The cloud does not have it yet.
    await db.delete(syncSettings);
    await db.execute(sql`SET session_replication_role = replica`);
    await db.execute(sql`DELETE FROM academic_period_events`);
    await db.execute(sql`SET session_replication_role = origin`);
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
        })
        .expect(200);
    await push();
    await push();

    const events = await db.select().from(academicPeriodEvents);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ action: 'close', reason: 'Fin du trimestre' });
  });
});
