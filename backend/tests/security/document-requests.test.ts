import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { configureDocuments } from '@/modules/documents/documents.module';
import { bearer } from '../setup/auth';
import {
  MemoryFiles,
  classWithGrades,
  directorOf,
  issueBody,
  publishedStarter,
} from '../setup/documents';
import {
  createParent,
  createTenant,
  createUser,
  linkParentToStudent,
  type Tenant,
} from '../setup/factories';

const app = createApp();

beforeEach(() => {
  configureDocuments({ files: new MemoryFiles(), verifyBaseUrl: 'https://app.example.org' });
});
afterAll(() => configureDocuments({}));

async function tokenFor(
  tenant: Tenant,
  role: 'student' | 'parent' | 'secretary' | 'admin' | 'teacher',
  links: { studentId?: string; parentId?: string } = {},
) {
  const user = await createUser(role, links);
  return bearer({
    id: user.id,
    role,
    schoolId: tenant.schoolId,
    subSchoolId: tenant.subSchoolId,
  });
}

describe('document requests', () => {
  let tenant: Tenant;
  let data: Awaited<ReturnType<typeof classWithGrades>>;
  let templateId: string;
  let director: string;
  let secretary: string;
  let student: string;
  let parent: string;
  let classmate: string;
  let childId: string;

  const api = (method: 'get' | 'post' | 'put', path: string, token: string) =>
    request(app)[method](`/api/document-requests${path}`).set('Authorization', token);
  const school = () => `subSchoolId=${tenant.subSchoolId}`;
  const allow = (token: string, requestable = true) =>
    api('put', `/templates/${templateId}?${school()}`, token).send({ requestable });
  const ask = (token: string, body: object = {}) =>
    api('post', '/mine', token).send({
      studentId: childId,
      templateId,
      academicPeriodId: data.period.id,
      ...body,
    });
  const mine = async (token: string) => (await api('get', '/mine', token).expect(200)).body.data;
  const issueFor = (token: string, requestId: string, student_ = data.students[0]!) =>
    request(app)
      .post('/api/documents/issued')
      .set('Authorization', token)
      .send({ ...issueBody(data, student_), templateId, requestId });

  beforeEach(async () => {
    tenant = await createTenant();
    director = await directorOf(tenant);
    templateId = (await publishedStarter(director)).id;
    data = await classWithGrades(tenant);
    const [child, other] = data.students;
    childId = child!.id;

    secretary = await tokenFor(tenant, 'secretary');
    student = await tokenFor(tenant, 'student', { studentId: childId });
    classmate = await tokenFor(tenant, 'student', { studentId: other!.id });
    const guardian = await createParent(tenant.subSchoolId);
    await linkParentToStudent(guardian.id, childId);
    parent = await tokenFor(tenant, 'parent', { parentId: guardian.id });
  });

  describe('what a family may ask for', () => {
    it('offers nothing until the school opens a template', async () => {
      const options = (await api('get', '/mine/options', student).expect(200)).body.data;

      expect(options).toEqual([expect.objectContaining({ studentId: childId, templates: [] })]);
      await ask(student).expect(404);
    });

    it('offers the templates the school opened, with the periods', async () => {
      await allow(secretary).expect(200);

      const [option] = (await api('get', '/mine/options', parent).expect(200)).body.data;

      expect(option.templates).toEqual([
        { id: templateId, name: 'Bulletin officiel', documentType: 'bulletin' },
      ]);
      expect(option.periods).toEqual([{ id: data.period.id, name: '1er Trimestre' }]);
    });

    it('lets only the heads and the secretary open a template', async () => {
      const admin = await tokenFor(tenant, 'admin');

      await allow(admin).expect(403);
      await allow(student).expect(403);
      await allow(director).expect(200);

      const list = await api('get', `/templates?${school()}`, admin).expect(200);
      expect(list.body.data).toEqual([
        expect.objectContaining({ id: templateId, requestable: true }),
      ]);
    });

    it('refuses to open a template of another school', async () => {
      const elsewhere = await createTenant();
      const theirDirector = await directorOf(elsewhere);

      await api(
        'put',
        `/templates/${templateId}?subSchoolId=${elsewhere.subSchoolId}`,
        theirDirector,
      )
        .send({ requestable: true })
        .expect(404);
    });
  });

  describe('asking', () => {
    beforeEach(() => allow(director).expect(200));

    it.each([
      ['the student', () => student],
      ['their parent', () => parent],
    ])('lets %s ask and follow the request', async (_who, token) => {
      await ask(token(), { note: 'Pour une inscription' }).expect(201);

      expect(await mine(token())).toEqual([
        expect.objectContaining({
          status: 'pending',
          title: 'Bulletin officiel',
          periodName: '1er Trimestre',
          note: 'Pour une inscription',
          documentId: null,
        }),
      ]);
    });

    it('hides the requests of a student from the others, who cannot ask in their name', async () => {
      await ask(student).expect(201);

      expect(await mine(classmate)).toEqual([]);
      await ask(classmate).expect(404);
    });

    it('requires the period of a report card', async () => {
      await ask(student, { academicPeriodId: undefined }).expect(400);
    });

    it('refuses the same request twice while it waits', async () => {
      await ask(student).expect(201);

      await ask(parent).expect(409);
    });

    it('lets the family cancel a pending request, and ask again', async () => {
      const { id } = (await ask(student).expect(201)).body.data;

      await api('post', `/mine/${id}/cancel`, classmate).expect(404);
      await api('post', `/mine/${id}/cancel`, parent).expect(200);

      expect((await mine(student))[0].status).toBe('cancelled');
      await ask(student).expect(201);
    });
  });

  describe('processing', () => {
    let requestId: string;

    beforeEach(async () => {
      await allow(director).expect(200);
      requestId = (await ask(student).expect(201)).body.data.id;
    });

    it.each(['secretary', 'admin'] as const)(
      'shows the pending requests to the %s',
      async (role) => {
        const token = await tokenFor(tenant, role);

        const res = await api('get', `?${school()}&status=pending`, token).expect(200);

        expect(res.body.data).toEqual([
          expect.objectContaining({
            id: requestId,
            studentId: childId,
            templateId,
            documentType: 'bulletin',
            academicPeriodId: data.period.id,
            classId: data.klass.id,
          }),
        ]);
      },
    );

    it('keeps the list from teachers, families and other schools', async () => {
      const teacher = await tokenFor(tenant, 'teacher');
      const elsewhere = await createTenant();
      const theirDirector = await directorOf(elsewhere);

      await api('get', `?${school()}`, teacher).expect(403);
      await api('get', `?${school()}`, student).expect(403);
      await api('get', `?${school()}`, theirDirector).expect(403);
      await api('post', `/${requestId}/reject`, theirDirector).send({ reason: 'Non' }).expect(404);
    });

    it('tells the family why a request was refused', async () => {
      await api('post', `/${requestId}/reject`, secretary).send({ reason: ' ' }).expect(400);
      await api('post', `/${requestId}/reject`, secretary)
        .send({ reason: 'Frais à régler' })
        .expect(200);

      expect((await mine(parent))[0]).toMatchObject({
        status: 'rejected',
        rejectionReason: 'Frais à régler',
      });
      await api('post', `/${requestId}/reject`, secretary).send({ reason: 'Encore' }).expect(409);
      await issueFor(director, requestId).expect(409);
    });

    it('closes the request with the document the family can download', async () => {
      const issued = await issueFor(director, requestId).expect(201);

      const [closed] = await mine(student);
      expect(closed).toMatchObject({
        status: 'issued',
        documentId: issued.body.data.id,
        // The name of the file the family saves.
        documentNumber: issued.body.data.number,
      });
      await request(app)
        .get(`/api/documents/mine/${closed.documentId}/pdf`)
        .set('Authorization', student)
        .expect(200);
      await issueFor(director, requestId).expect(409);
    });

    it('refuses to answer a request with the document of another student', async () => {
      await issueFor(director, requestId, data.students[1]!).expect(400);

      expect((await mine(student))[0].status).toBe('pending');
    });

    it('keeps the request pending when the document cannot be issued', async () => {
      // Nobody opened this template to delegation: the secretary may not sign it.
      await issueFor(secretary, requestId).expect(403);

      expect((await mine(student))[0].status).toBe('pending');
      await issueFor(director, requestId).expect(201);
    });

    it('no longer offers a document that was revoked', async () => {
      const issued = await issueFor(director, requestId).expect(201);
      await request(app)
        .post(`/api/documents/issued/${issued.body.data.id}/revoke`)
        .set('Authorization', director)
        .send({ reason: 'Erreur' })
        .expect(200);

      expect((await mine(student))[0]).toMatchObject({ status: 'issued', documentId: null });
    });
  });
});
