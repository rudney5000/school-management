import request from 'supertest';
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import {
  changeRequests,
  documentOutbox,
  grades,
  parents,
  schoolServers,
  studentAttendances,
  syncSettings,
  teacherAttendances,
} from '@/db/schema';
import { applyCloudChanges } from '@/lib/school-server/apply-cloud-changes';
import { configureDocuments } from '@/modules/documents/documents.module';
import { SchoolServersService } from '@/modules/school-servers/school-servers.service';
import { pendingChanges } from '@/modules/school-servers/sync-journal';
import { bearer } from '../setup/auth';
import {
  MemoryFiles,
  classWithGrades,
  directorOf,
  issueBody,
  publishedStarter,
} from '../setup/documents';
import {
  createAcademicPeriod,
  createAdminIn,
  createClass,
  createCourse,
  createEnrollment,
  createParent,
  createStudent,
  createTeacherIn,
  createTenant,
  createUser,
  createWorker,
  linkParentToStudent,
  type Tenant,
} from '../setup/factories';

const app = createApp();
const servers = new SchoolServersService();

/**
 * The last routes of the audit that were only read, called for real with the ids of another
 * school. Each has a control: the owner is served, so a refusal or an empty answer means something.
 */

const parentOf = async (tenant: Tenant) => {
  const parent = await createParent(tenant.subSchoolId);
  const user = await createUser('parent', { parentId: parent.id });
  await db.update(parents).set({ userId: user.id }).where(eq(parents.id, parent.id));
  const student = await createStudent(tenant.subSchoolId);
  await linkParentToStudent(parent.id, student.id);
  const token = bearer({
    id: user.id,
    role: 'parent',
    schoolId: tenant.schoolId,
    subSchoolId: tenant.subSchoolId,
  });
  return { parent, student, token };
};

describe('the lists of a parent, filtered by an id of another school', () => {
  let mine: Tenant;
  let theirs: Tenant;
  let owner: Awaited<ReturnType<typeof parentOf>>;
  let outsider: Awaited<ReturnType<typeof parentOf>>;
  let teacherId: string;
  let strangerChild: { id: string };

  const get = (path: string, token: string, subSchoolId: string) =>
    request(app)
      .get(`${path}${path.includes('?') ? '&' : '?'}subSchoolId=${subSchoolId}`)
      .set('Authorization', token);

  beforeEach(async () => {
    mine = await createTenant();
    theirs = await createTenant();
    owner = await parentOf(theirs);
    outsider = await parentOf(mine);
    const { teacher } = await createTeacherIn(theirs.subSchoolId);
    teacherId = teacher.id;
    // A child of the same school that is not the owner's, with an absence of their own.
    strangerChild = await createStudent(theirs.subSchoolId);
    await db.insert(studentAttendances).values([
      {
        subSchoolId: theirs.subSchoolId,
        studentId: owner.student.id,
        teacherId,
        date: '2026-12-01',
        status: 'ABSENT',
      },
      {
        subSchoolId: theirs.subSchoolId,
        studentId: strangerChild.id,
        teacherId,
        date: '2026-12-01',
        status: 'ABSENT',
      },
    ]);
    await db.insert(teacherAttendances).values({
      subSchoolId: theirs.subSchoolId,
      teacherId,
      date: '2026-12-01',
      status: 'PRESENT',
    });
  });

  it('serves a parent the attendance of their own child, and no other of the school', async () => {
    const own = await get(
      '/api/attendances/students/my-children',
      owner.token,
      theirs.subSchoolId,
    ).expect(200);
    expect(own.body.data.data.map((r: { studentId: string }) => r.studentId)).toEqual([
      owner.student.id,
    ]);

    // Asking for the other child of the same school, by name, changes nothing.
    const other = await get(
      `/api/attendances/students/my-children?ids=${strangerChild.id}`,
      owner.token,
      theirs.subSchoolId,
    ).expect(200);
    expect(other.body.data.data).toEqual([]);
  });

  it('gives a parent of another school nothing, by id or by campus', async () => {
    for (const path of [
      `/api/attendances/students/my-children?ids=${owner.student.id}`,
      `/api/attendances/students/my-children?ids=${strangerChild.id}`,
      '/api/attendances/students/my-children',
    ]) {
      // Their own campus, and the campus of the owner, which the token overrides.
      for (const campus of [mine.subSchoolId, theirs.subSchoolId]) {
        const res = await get(path, outsider.token, campus);
        expect(res.status, path).toBe(200);
        expect(res.body.data.data, `${path} @ ${campus}`).toEqual([]);
      }
    }
  });

  it('serves a parent the teachers of their child, and none to a parent of another school', async () => {
    const own = await get(
      '/api/attendances/teachers/my-children-teachers',
      owner.token,
      theirs.subSchoolId,
    ).expect(200);
    expect(own.body.data.data.map((r: { teacherId: string }) => r.teacherId)).toEqual([teacherId]);

    for (const campus of [mine.subSchoolId, theirs.subSchoolId]) {
      for (const path of [
        `/api/attendances/teachers/my-children-teachers?ids=${teacherId}`,
        '/api/attendances/teachers/my-children-teachers',
      ]) {
        const res = await get(path, outsider.token, campus);
        expect(res.status, path).toBe(200);
        expect(res.body.data.data, `${path} @ ${campus}`).toEqual([]);
      }
    }
  });

  it('lists the staff of the school of the own children only', async () => {
    const admin = await createAdminIn(theirs.subSchoolId);
    const staffOf = async (token: string, query = '') =>
      (
        await request(app)
          .get(`/api/chats/contactable-staff${query}`)
          .set('Authorization', token)
          .expect(200)
      ).body.data.staff.map((s: { id: string }) => s.id);

    expect(await staffOf(owner.token)).toContain(admin.user.id);
    expect(await staffOf(owner.token, `?studentId=${owner.student.id}`)).toContain(admin.user.id);
    expect(await staffOf(outsider.token)).not.toContain(admin.user.id);

    // The child of another parent, even of the same school, is refused outright.
    for (const id of [strangerChild.id, owner.student.id]) {
      await request(app)
        .get(`/api/chats/contactable-staff?studentId=${id}`)
        .set('Authorization', outsider.token)
        .expect(403);
    }
    await request(app)
      .get(`/api/chats/contactable-staff?studentId=${strangerChild.id}`)
      .set('Authorization', owner.token)
      .expect(403);
  });
});

describe('the pending actions of the documents of another school', () => {
  let mine: Tenant;
  let theirs: Tenant;
  let outsider: string;
  let owner: string;
  let entry: string;

  beforeEach(async () => {
    configureDocuments({ files: new MemoryFiles(), verifyBaseUrl: 'https://app.example.org' });
    mine = await createTenant();
    theirs = await createTenant();
    outsider = await directorOf(mine);
    owner = await directorOf(theirs);
    await publishedStarter(owner);
    const data = await classWithGrades(theirs);
    const issued = await request(app)
      .post('/api/documents/issued')
      .set('Authorization', owner)
      .send(issueBody(data))
      .expect(201);
    entry = crypto.randomUUID();
    await db.insert(documentOutbox).values({
      id: entry,
      schoolId: theirs.schoolId,
      issuedDocumentId: issued.body.data.id,
      event: 'afterIssue',
      fn: 'publishToParentPortal',
      status: 'failed',
      attempts: 5,
      lastError: 'down',
    });
  });

  afterAll(() => configureDocuments({}));

  it('lets only its own school retry a failed one', async () => {
    const status = async () =>
      (await db.select().from(documentOutbox).where(eq(documentOutbox.id, entry)))[0]!.status;

    const refused = await request(app)
      .post(`/api/documents/outbox/${entry}/retry?subSchoolId=${mine.subSchoolId}`)
      .set('Authorization', outsider);
    expect([403, 404]).toContain(refused.status);
    expect(await status(), 'nothing of theirs was touched').toBe('failed');

    await request(app)
      .post(`/api/documents/outbox/${entry}/retry?subSchoolId=${theirs.subSchoolId}`)
      .set('Authorization', owner)
      .expect(200);
    expect(await status()).toBe('pending');
  });

  it('lists nothing of theirs to another school', async () => {
    const own = await request(app).get('/api/documents/outbox').set('Authorization', owner);
    expect(own.body.data.map((e: { id: string }) => e.id)).toContain(entry);
    const other = await request(app).get('/api/documents/outbox').set('Authorization', outsider);
    expect(other.body.data.map((e: { id: string }) => e.id)).not.toContain(entry);
  });
});

describe('the change requests of another campus', () => {
  async function campus() {
    const tenant = await createTenant();
    const { user: admin } = await createAdminIn(tenant.subSchoolId);
    const worker = await createWorker(tenant.subSchoolId);
    const director = await createUser('director', { workerId: worker.id });
    const token = bearer({
      id: director.id,
      role: 'director',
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
      })
      .returning();
    await createEnrollment(student.id, klass.id);
    return { ...tenant, token, admin, student, grade: grade! };
  }

  it('shows the subjects of a student to their campus only', async () => {
    const theirs = await campus();
    const mine = await campus();
    const path = `/api/change-requests/targets?tableName=grades&studentId=${theirs.student.id}`;

    const own = await request(app).get(path).set('Authorization', theirs.token).expect(200);
    expect(own.body.data.map((t: { rowId: string }) => t.rowId)).toEqual([theirs.grade.id]);
    // From another campus, with the student of the first: nothing, not even a refusal that tells.
    const other = await request(app).get(path).set('Authorization', mine.token).expect(200);
    expect(other.body.data).toEqual([]);
  });

  it('lets only the director of the campus decide a request of it', async () => {
    const theirs = await campus();
    const mine = await campus();
    const { code } = await servers.generateCode(theirs.subSchoolId, theirs.admin.id);
    const { serverId } = await servers.activate({ code });
    const created = await request(app)
      .post('/api/change-requests')
      .set('Authorization', theirs.token)
      .send({
        tableName: 'grades',
        rowId: theirs.grade.id,
        changes: { score: 12 },
        reason: 'Erreur de report',
      })
      .expect(201);
    const id = created.body.data.id as string;

    // The request reaches the school, which this one database now plays.
    const { changes } = await pendingChanges(serverId);
    await db.delete(changeRequests);
    await db.delete(schoolServers);
    await db.insert(syncSettings).values({ key: 'outbox', value: 'on' });
    // The school changed the grade meanwhile: the request waits for the director's decision.
    await db.update(grades).set({ score: '15' }).where(eq(grades.id, theirs.grade.id));
    await applyCloudChanges(theirs.subSchoolId, changes);

    const decide = (token: string) =>
      request(app)
        .post(`/api/change-requests/${id}/decision`)
        .set('Authorization', token)
        .send({ decision: 'reject' });
    const status = async () =>
      (await db.select().from(changeRequests).where(eq(changeRequests.id, id)))[0]!.status;

    expect((await decide(mine.token)).status).toBe(404);
    expect(await status(), 'the other campus decided nothing').toBe('conflict');
    await decide(theirs.token).expect(200);
    expect(await status()).toBe('rejected');
  }, 30_000);
});
