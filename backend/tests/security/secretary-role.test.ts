import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { configureDocuments } from '@/modules/documents/documents.module';
import { MemoryFiles, classWithGrades, issueBody } from '../setup/documents';
import {
  createClass,
  createStudent,
  createTenant,
  createUser,
  createWorker,
  type Tenant,
} from '../setup/factories';

const app = createApp();

beforeEach(() => {
  configureDocuments({ files: new MemoryFiles(), verifyBaseUrl: 'https://app.example.org' });
});
afterAll(() => configureDocuments({}));

/** Signs in through the API, so the token carries what the server resolves. */
async function signIn(tenant: Tenant, role: 'secretary' | 'admin' | 'director' | 'worker') {
  const worker = await createWorker(tenant.subSchoolId);
  const user = await createUser(role, { workerId: worker.id });
  const res = await request(app)
    .post('/api/auth/login')
    .send({ identifier: user.email, password: 'password123' })
    .expect(200);
  return `Bearer ${res.body.data.accessToken}`;
}

describe('the secretary', () => {
  let tenant: Tenant;
  let secretary: string;

  beforeEach(async () => {
    tenant = await createTenant();
    secretary = await signIn(tenant, 'secretary');
  });

  const as = (token: string) => ({
    get: (url: string) => request(app).get(url).set('Authorization', token),
    post: (url: string) => request(app).post(url).set('Authorization', token),
    patch: (url: string) => request(app).patch(url).set('Authorization', token),
    delete: (url: string) => request(app).delete(url).set('Authorization', token),
  });

  it('designs a template, issues a document, downloads it and revokes it', async () => {
    const data = await classWithGrades(tenant);
    const me = as(secretary);

    const template = await me
      .post('/api/documents/templates')
      .send({ documentType: 'bulletin', name: 'Bulletin', starter: 'bulletin-officiel-rdc' })
      .expect(201);
    await me.post(`/api/documents/templates/${template.body.data.id}/publish`).send({}).expect(201);
    // Only the head of the school opens a template to delegation.
    await as(await signIn(tenant, 'director'))
      .post(`/api/documents/templates/${template.body.data.id}/delegation`)
      .send({ delegable: true })
      .expect(200);

    const issued = await me.post('/api/documents/issued').send(issueBody(data)).expect(201);
    await me.get(`/api/documents/issued/${issued.body.data.id}/pdf`).expect(200);
    const revoked = await me
      .post(`/api/documents/issued/${issued.body.data.id}/revoke`)
      .send({ reason: 'Erreur de saisie' })
      .expect(200);
    expect(revoked.body.data.status).toBe('revoked');
  });

  it.each(['students', 'classes', 'academic-periods', 'enrollments'])(
    'reads the %s needed to issue a document',
    async (resource) => {
      await as(secretary).get(`/api/${resource}?subSchoolId=${tenant.subSchoolId}`).expect(200);
    },
  );

  it('cannot read another school', async () => {
    const other = await createTenant();

    const foreigner = await createStudent(other.subSchoolId);

    // The students list ignores the parameter: the account's own sub-school wins.
    const res = await as(secretary)
      .get(`/api/students?subSchoolId=${other.subSchoolId}`)
      .expect(200);
    expect(JSON.stringify(res.body)).not.toContain(foreigner.id);
    await as(secretary)
      .get(`/api/documents/templates?subSchoolId=${other.subSchoolId}`)
      .expect(403);
  });

  it('enrols a student in a class of her school, and not in another one', async () => {
    const student = await createStudent(tenant.subSchoolId);
    const klass = await createClass(tenant.subSchoolId);
    const other = await createTenant();
    const foreignClass = await createClass(other.subSchoolId);

    const res = await as(secretary)
      .post('/api/enrollments')
      .send({ studentId: student.id, classId: klass.id })
      .expect(201);
    await as(secretary)
      .post('/api/enrollments')
      .send({ studentId: student.id, classId: foreignClass.id })
      .expect(404);

    // Taking a student out of a class stays with the direction.
    await as(secretary).delete(`/api/enrollments/${res.body.data.id}`).expect(403);
  });

  it('adds and edits students, and cannot remove one', async () => {
    // The body is empty on purpose: 400 shows the request passed the role check.
    await as(secretary).post('/api/students').send({}).expect(400);

    const student = await createStudent(tenant.subSchoolId);
    const url = `/api/students/${student.id}?subSchoolId=${tenant.subSchoolId}`;
    await as(secretary).patch(url).send({ phone: '+243900000000' }).expect(200);
    await as(secretary).delete(url).expect(403);
  });

  it('leaves the other roles as they were', async () => {
    const admin = await signIn(tenant, 'admin');
    const worker = await signIn(tenant, 'worker');

    await as(admin).post('/api/documents/folders').send({ name: 'X' }).expect(403);
    await as(worker).get('/api/documents/templates').expect(403);
  });

  it('has an account created by a director, never by an admin', async () => {
    const director = await signIn(tenant, 'director');
    const admin = await signIn(tenant, 'admin');
    const worker = await createWorker(tenant.subSchoolId);
    const account = (username: string) => ({
      username,
      password: 'password123',
      role: 'secretary',
      workerId: worker.id,
    });

    // She holds rights on documents that an admin does not have.
    await as(admin).post('/api/auth/register').send(account('sec.one')).expect(403);
    await as(director).post('/api/auth/register').send(account('sec.two')).expect(201);
  });
});
