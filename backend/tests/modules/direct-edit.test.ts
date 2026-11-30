import request from 'supertest';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import { changeRequests, exams, grades, studentAttendances, syncSettings } from '@/db/schema';
import { applyCloudChanges } from '@/lib/school-server/apply-cloud-changes';
import { StudentAttendanceService } from '@/modules/attendances/attendances.service';
import { ExamResultsService } from '@/modules/exams/exams.service';
import { GradesService } from '@/modules/grades/grades.service';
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
const gradesService = new GradesService();
const attendances = new StudentAttendanceService();
const servers = new SchoolServersService();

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
  return { user, token };
}

async function campus() {
  const tenant = await createTenant();
  const director = await person(tenant, 'director');
  const admin = await person(tenant, 'admin');
  const student = await createStudent(tenant.subSchoolId);
  const klass = await createClass(tenant.subSchoolId);
  const course = await createCourse(tenant.subSchoolId);
  const period = await createAcademicPeriod(tenant.subSchoolId);
  const base = {
    subSchoolId: tenant.subSchoolId,
    studentId: student.id,
    courseId: course.id,
    classId: klass.id,
    academicPeriodId: period.id,
    gradeType: 'homework' as const,
    score: '9',
    maxScore: '20',
    coefficient: '1',
    gradedBy: director.user.id,
    teacherId: null,
  };
  const grade = await gradesService.create(base);
  const activate = async () => {
    const { user } = await createAdminIn(tenant.subSchoolId);
    const { code } = await servers.generateCode(tenant.subSchoolId, user.id);
    return servers.activate({ code });
  };
  return { ...tenant, director, admin, student, klass, course, period, base, grade, activate };
}
type Campus = Awaited<ReturnType<typeof campus>>;

const refused = (work: Promise<unknown>) =>
  expect(work).rejects.toMatchObject({ code: 'USE_CHANGE_REQUEST', statusCode: 409 });

describe('no direct change from the cloud where the school has its server (ADR-010 D3)', () => {
  let c: Campus;
  beforeEach(async () => {
    c = await campus();
  });

  it('lets a campus without a server be changed directly', async () => {
    const updated = await gradesService.update(
      c.grade.id,
      c.subSchoolId,
      { score: '12' },
      { gradedBy: c.director.user.id, teacherId: undefined },
    );

    expect(updated.score).toBe('12.00');
  });

  it('refuses every way of writing a grade, and changes nothing', async () => {
    await c.activate();
    const author = { gradedBy: c.director.user.id, teacherId: undefined };

    await refused(gradesService.create(c.base));
    await refused(gradesService.update(c.grade.id, c.subSchoolId, { score: '12' }, author));
    await refused(gradesService.delete(c.grade.id, c.subSchoolId, c.director.user.id));
    await refused(
      gradesService.bulkCreate(
        {
          courseId: c.course.id,
          classId: c.klass.id,
          academicPeriodId: c.period.id,
          gradeType: 'homework',
          maxScore: 20,
          coefficient: 1,
          results: [{ studentId: c.student.id, score: 18 }],
        },
        c.subSchoolId,
        c.director.user.id,
        null,
      ),
    );
    expect((await db.select().from(grades).where(eq(grades.id, c.grade.id)))[0].score).toBe('9.00');
  });

  it('refuses every way of writing an attendance and an exam result', async () => {
    const made = await attendances.create(
      { subSchoolId: c.subSchoolId, studentId: c.student.id, date: '2026-11-20', status: 'ABSENT' },
      c.director.user.id,
    );
    const [exam] = await db
      .insert(exams)
      .values({
        title: 'Contrôle',
        courseId: c.course.id,
        classId: c.klass.id,
        subSchoolId: c.subSchoolId,
        academicPeriodId: c.period.id,
        examDate: new Date('2026-11-10'),
      })
      .returning();
    await c.activate();
    const author = { recordedBy: c.director.user.id, teacherId: undefined };

    await refused(
      attendances.create(
        {
          subSchoolId: c.subSchoolId,
          studentId: c.student.id,
          date: '2026-11-21',
          status: 'ABSENT',
        },
        c.director.user.id,
      ),
    );
    await refused(attendances.update(made.id, c.subSchoolId, { status: 'EXCUSED' }, author));
    await refused(attendances.delete(made.id, c.subSchoolId, c.director.user.id));
    await refused(
      attendances.bulkUpsert(
        {
          subSchoolId: c.subSchoolId,
          date: '2026-11-22',
          records: [{ studentId: c.student.id, status: 'PRESENT' }],
        },
        c.director.user.id,
      ),
    );
    await refused(
      new ExamResultsService().bulkUpsert(
        { examId: exam.id, results: [{ studentId: c.student.id, score: 15 }] },
        c.subSchoolId,
        c.director.user.id,
        'director',
      ),
    );
    expect(await db.select().from(studentAttendances)).toHaveLength(1);
  });

  it('says so to the person at the screen, whoever they are', async () => {
    await c.activate();

    for (const who of [c.director, c.admin]) {
      const res = await request(app)
        .patch(`/api/grades/${c.grade.id}?subSchoolId=${c.subSchoolId}`)
        .set('Authorization', who.token)
        .send({ score: 12 })
        .expect(409);
      expect(res.body.error).toMatchObject({ code: 'USE_CHANGE_REQUEST' });
      expect(res.body.error.message).toContain('Modifications demandées');
    }
  });

  it('is lifted at the school itself, and once the server is revoked', async () => {
    await c.activate();
    await servers.revoke(c.subSchoolId, c.director.user.id);
    await gradesService.update(
      c.grade.id,
      c.subSchoolId,
      { score: '12' },
      { gradedBy: c.director.user.id, teacherId: undefined },
    );
    await c.activate();
    await db.insert(syncSettings).values({ key: 'outbox', value: 'on' });

    const updated = await gradesService.update(
      c.grade.id,
      c.subSchoolId,
      { score: '13' },
      { gradedBy: c.director.user.id, teacherId: undefined },
    );

    expect(updated.score).toBe('13.00');
  });

  it("does not touch another campus's freedom", async () => {
    const other = await campus();
    await c.activate();

    const updated = await gradesService.update(
      other.grade.id,
      other.subSchoolId,
      { score: '12' },
      { gradedBy: other.director.user.id, teacherId: undefined },
    );

    expect(updated.score).toBe('12.00');
  });
});

describe('only a director may be applied without permission (ADR-014)', () => {
  let c: Campus;
  beforeEach(async () => {
    c = await campus();
  });

  /** Asks from the cloud, then plays the school on this one database. */
  async function sentToSchool(token: string) {
    const { serverId } = await c.activate();
    const asked = await request(app)
      .post('/api/change-requests')
      .set('Authorization', token)
      .send({
        tableName: 'grades',
        rowId: c.grade.id,
        changes: { score: 12 },
        reason: 'Erreur de report',
      })
      .expect(201);
    const { changes } = await pendingChanges(serverId);
    await db.delete(changeRequests);
    await db.insert(syncSettings).values({ key: 'outbox', value: 'on' });
    await applyCloudChanges(c.subSchoolId, changes);
    return asked.body.data as { id: string; requestedByRole: string };
  }
  const score = async () =>
    (await db.select().from(grades).where(eq(grades.id, c.grade.id)))[0].score;
  const status = async (id: string) =>
    (await db.select().from(changeRequests).where(eq(changeRequests.id, id)))[0].status;

  it("applies a director's request at once, under their responsibility", async () => {
    const asked = await sentToSchool(c.director.token);

    expect(asked.requestedByRole).toBe('director');
    expect(await score()).toBe('12.00');
    expect(await status(asked.id)).toBe('applied');
  });

  it("keeps an admin's request waiting for the director, whatever the data", async () => {
    const asked = await sentToSchool(c.admin.token);

    expect(await score()).toBe('9.00');
    expect(await status(asked.id)).toBe('pending');
  });

  it('applies it once the director allows it, naming both', async () => {
    const asked = await sentToSchool(c.admin.token);

    await request(app)
      .post(`/api/change-requests/${asked.id}/decision`)
      .set('Authorization', c.director.token)
      .send({ decision: 'apply', currentVersion: 1, note: 'Copie vérifiée' })
      .expect(200);

    expect(await score()).toBe('12.00');
    expect(await status(asked.id)).toBe('applied');
  });

  it('lets the director refuse it, and nobody else decide', async () => {
    const asked = await sentToSchool(c.admin.token);

    await request(app)
      .post(`/api/change-requests/${asked.id}/decision`)
      .set('Authorization', c.admin.token)
      .send({ decision: 'apply', currentVersion: 1 })
      .expect(403);
    await request(app)
      .post(`/api/change-requests/${asked.id}/decision`)
      .set('Authorization', c.director.token)
      .send({ decision: 'reject' })
      .expect(200);

    expect(await score()).toBe('9.00');
    expect(await status(asked.id)).toBe('rejected');
  });

  it('refuses to apply over a value the director has not seen', async () => {
    const asked = await sentToSchool(c.admin.token);
    await db.update(grades).set({ score: '15' }).where(eq(grades.id, c.grade.id));

    await request(app)
      .post(`/api/change-requests/${asked.id}/decision`)
      .set('Authorization', c.director.token)
      .send({ decision: 'apply', currentVersion: 1 })
      .expect(409);

    expect(await score()).toBe('15.00');
  });
});
