import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { configureDocuments } from '@/modules/documents/documents.module';
import baseTemplates from '@/modules/documents/starters/base-templates.json';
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
  createStudent,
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
  role: 'student' | 'parent',
  links: { studentId?: string; parentId?: string },
) {
  const user = await createUser(role, links);
  return bearer({
    id: user.id,
    email: user.email ?? undefined,
    role,
    schoolId: tenant.schoolId,
    subSchoolId: tenant.subSchoolId,
  });
}

describe('documents of students and parents', () => {
  let director: string;
  let student: string;
  let classmate: string;
  let parent: string;
  let documentId: string;
  let number: string;
  let childId: string;

  beforeEach(async () => {
    const tenant = await createTenant();
    director = await directorOf(tenant);
    await publishedStarter(director);
    const data = await classWithGrades(tenant);
    const [child, other] = data.students;
    childId = child!.id;

    const issued = await request(app)
      .post('/api/documents/issued')
      .set('Authorization', director)
      .send(issueBody(data, child))
      .expect(201);
    documentId = issued.body.data.id;
    number = issued.body.data.number;

    student = await tokenFor(tenant, 'student', { studentId: child!.id });
    classmate = await tokenFor(tenant, 'student', { studentId: other!.id });
    const guardian = await createParent(tenant.subSchoolId);
    await linkParentToStudent(guardian.id, child!.id);
    parent = await tokenFor(tenant, 'parent', { parentId: guardian.id });
  });

  const list = (token: string) =>
    request(app).get('/api/documents/mine').set('Authorization', token).expect(200);
  const download = (token: string) =>
    request(app).get(`/api/documents/mine/${documentId}/pdf`).set('Authorization', token);

  it.each([
    ['the student', () => student],
    ['their parent', () => parent],
  ])('lets %s list and download the document', async (_who, token) => {
    const res = await list(token());
    expect(res.body.data).toEqual([
      expect.objectContaining({ id: documentId, number, documentType: 'bulletin' }),
    ]);
    // Only what the page shows: no grades, no internal ids.
    expect(res.body.data[0]).not.toHaveProperty('payload');

    const pdf = await download(token()).expect(200);
    expect(pdf.headers['content-type']).toContain('application/pdf');
  });

  it('shows nothing to another student, who cannot download it either', async () => {
    expect((await list(classmate)).body.data).toEqual([]);
    await download(classmate).expect(404);
  });

  it('shows nothing to an account linked to no student', async () => {
    const tenant = await createTenant();
    const stranger = await tokenFor(tenant, 'parent', {});

    expect((await list(stranger)).body.data).toEqual([]);
    await download(stranger).expect(404);
  });

  it('shows a certificate attached to the student, not one attached to nobody', async () => {
    const certificate = baseTemplates.find((t) => t.key === 'liste-fournitures')!;
    const created = await request(app)
      .post('/api/documents/templates')
      .set('Authorization', director)
      .send({ documentType: 'free', name: certificate.name, layout: certificate.layout })
      .expect(201);
    await request(app)
      .post(`/api/documents/templates/${created.body.data.id}/publish`)
      .set('Authorization', director)
      .send({})
      .expect(201);
    const issueFree = (params: { studentId?: string }) =>
      request(app)
        .post('/api/documents/issued')
        .set('Authorization', director)
        .send({
          type: 'free',
          templateId: created.body.data.id,
          params,
          fields: { className: '6e A', schoolYear: '2025-2026', supplies: 'Cahiers' },
        });

    const attached = await issueFree({ studentId: childId }).expect(201);
    await issueFree({}).expect(201);

    const ids = (await list(student)).body.data.map((d: { id: string }) => d.id);
    expect(ids.sort()).toEqual([documentId, attached.body.data.id].sort());
    expect((await list(classmate)).body.data).toEqual([]);

    // A student of another school cannot be attached.
    const elsewhere = await createTenant();
    const foreigner = await createStudent(elsewhere.subSchoolId);
    await issueFree({ studentId: foreigner.id }).expect(404);
  });

  it('hides a revoked document', async () => {
    await request(app)
      .post(`/api/documents/issued/${documentId}/revoke`)
      .set('Authorization', director)
      .send({ reason: 'Erreur de note' })
      .expect(200);

    expect((await list(student)).body.data).toEqual([]);
    await download(student).expect(404);
  });

  it('is reserved to students and parents, who still cannot use the staff routes', async () => {
    await request(app).get('/api/documents/mine').set('Authorization', director).expect(403);
    await request(app).get('/api/documents/mine').expect(401);
    await request(app).get('/api/documents/issued').set('Authorization', student).expect(403);
  });
});
