import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { configureDocuments } from '@/modules/documents/documents.module';
import { bearer } from '../setup/auth';
import { MemoryFiles, classWithGrades, issueBody, publishedStarter } from '../setup/documents';
import {
  createParent,
  createSubSchool,
  createTenant,
  createUser,
  createWorker,
  linkParentToStudent,
  type Tenant,
} from '../setup/factories';

const app = createApp();

beforeEach(() => {
  configureDocuments({ files: new MemoryFiles(), verifyBaseUrl: 'https://app.example.org' });
});
afterAll(() => configureDocuments({}));

describe('notifications of document requests', () => {
  let tenant: Tenant;
  let data: Awaited<ReturnType<typeof classWithGrades>>;
  let templateId: string;
  let director: string;
  let secretary: string;
  let admin: string;
  let teacher: string;
  let neighbour: string;
  let student: string;
  let parent: string;
  let classmate: string;

  const token = (id: string, role: string, subSchoolId = tenant.subSchoolId) =>
    bearer({ id, role: role as 'director', schoolId: tenant.schoolId, subSchoolId });
  const staff = async (
    role: 'director' | 'secretary' | 'admin' | 'teacher',
    subSchoolId = tenant.subSchoolId,
  ) => {
    const worker = await createWorker(subSchoolId);
    const user = await createUser(role, { workerId: worker.id });
    return token(user.id, role, subSchoolId);
  };
  const inbox = async (who: string) =>
    (await request(app).get('/api/notifications').set('Authorization', who).expect(200)).body.data;
  const ask = async () =>
    (
      await request(app)
        .post('/api/document-requests/mine')
        .set('Authorization', student)
        .send({
          studentId: data.students[0]!.id,
          templateId,
          academicPeriodId: data.period.id,
        })
        .expect(201)
    ).body.data.id as string;

  beforeEach(async () => {
    tenant = await createTenant();
    director = await staff('director');
    secretary = await staff('secretary');
    admin = await staff('admin');
    teacher = await staff('teacher');
    neighbour = await staff('director', await createSubSchool(tenant.schoolId));
    templateId = (await publishedStarter(director)).id;
    data = await classWithGrades(tenant);
    const [child, other] = data.students;

    student = token((await createUser('student', { studentId: child!.id })).id, 'student');
    classmate = token((await createUser('student', { studentId: other!.id })).id, 'student');
    const guardian = await createParent(tenant.subSchoolId);
    await linkParentToStudent(guardian.id, child!.id);
    parent = token((await createUser('parent', { parentId: guardian.id })).id, 'parent');

    await request(app)
      .put(`/api/document-requests/templates/${templateId}?subSchoolId=${tenant.subSchoolId}`)
      .set('Authorization', director)
      .send({ requestable: true })
      .expect(200);
  });

  it('starts empty', async () => {
    expect(await inbox(director)).toEqual({ unread: 0, items: [] });
  });

  it('tells those of the school who answer requests, and nobody else', async () => {
    await ask();

    for (const who of [director, secretary, admin]) {
      const { unread, items } = await inbox(who);
      expect(unread).toBe(1);
      expect(items[0]).toMatchObject({
        type: 'document_requested',
        params: {
          studentName: `${data.students[0]!.firstName} ${data.students[0]!.lastName}`,
          title: 'Bulletin officiel',
        },
        readAt: null,
      });
    }
    for (const who of [teacher, neighbour, student, parent]) {
      expect((await inbox(who)).unread).toBe(0);
    }
  });

  it('tells the student and the parents that the document is ready', async () => {
    const requestId = await ask();

    await request(app)
      .post('/api/documents/issued')
      .set('Authorization', director)
      .send({ ...issueBody(data), templateId, requestId })
      .expect(201);

    for (const who of [student, parent]) {
      expect((await inbox(who)).items).toEqual([
        expect.objectContaining({ type: 'document_ready' }),
      ]);
    }
    expect((await inbox(classmate)).unread).toBe(0);
  });

  it('tells the family why a request was refused', async () => {
    const requestId = await ask();

    await request(app)
      .post(`/api/document-requests/${requestId}/reject`)
      .set('Authorization', secretary)
      .send({ reason: 'Frais à régler' })
      .expect(200);

    expect((await inbox(parent)).items[0]).toMatchObject({
      type: 'document_refused',
      params: { reason: 'Frais à régler' },
    });
  });

  it('marks one as read, only by its owner', async () => {
    await ask();
    const [mine] = (await inbox(director)).items;
    const read = (who: string) =>
      request(app).post(`/api/notifications/${mine.id}/read`).set('Authorization', who);

    await read(secretary).expect(404);
    await read(director).expect(200);

    expect((await inbox(director)).unread).toBe(0);
    expect((await inbox(director)).items[0].readAt).not.toBeNull();
    expect((await inbox(secretary)).unread).toBe(1);
  });

  it('marks them all as read', async () => {
    const requestId = await ask();
    await request(app)
      .post(`/api/document-requests/${requestId}/reject`)
      .set('Authorization', director)
      .send({ reason: 'Doublon' })
      .expect(200);
    await ask();

    await request(app)
      .post('/api/notifications/read-all')
      .set('Authorization', director)
      .expect(200);

    expect((await inbox(director)).unread).toBe(0);
    expect((await inbox(admin)).unread).toBe(2);
  });

  it('needs an account', async () => {
    await request(app).get('/api/notifications').expect(401);
  });
});
