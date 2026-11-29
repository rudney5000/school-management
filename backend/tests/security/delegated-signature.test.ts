import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { configureDocuments } from '@/modules/documents/documents.module';
import { signerOf } from '@/modules/documents/document-signer';
import { bearer } from '../setup/auth';
import { MemoryFiles, classWithGrades, issueBody, publishedStarter } from '../setup/documents';
import { createTenant, createUser, createWorker, type Tenant } from '../setup/factories';

const app = createApp();

beforeEach(() => {
  configureDocuments({ files: new MemoryFiles(), verifyBaseUrl: 'https://app.example.org' });
});
afterAll(() => configureDocuments({}));

async function staff(tenant: Tenant, role: 'director' | 'secretary' | 'admin') {
  const worker = await createWorker(tenant.subSchoolId);
  const user = await createUser(role, { workerId: worker.id });
  return {
    id: user.id,
    name: `${worker.firstName} ${worker.lastName}`,
    token: bearer({ id: user.id, role, ...tenant }),
  };
}

describe('documents: signing by delegation', () => {
  let tenant: Tenant;
  let director: Awaited<ReturnType<typeof staff>>;
  let secretary: Awaited<ReturnType<typeof staff>>;
  let admin: Awaited<ReturnType<typeof staff>>;
  let templateId: string;
  let data: Awaited<ReturnType<typeof classWithGrades>>;

  beforeEach(async () => {
    tenant = await createTenant();
    director = await staff(tenant, 'director');
    secretary = await staff(tenant, 'secretary');
    admin = await staff(tenant, 'admin');
    templateId = (await publishedStarter(director.token)).id;
    data = await classWithGrades(tenant);
  });

  const allow = (token: string, delegable: boolean) =>
    request(app)
      .post(`/api/documents/templates/${templateId}/delegation`)
      .set('Authorization', token)
      .send({ delegable });
  const issue = (token: string) =>
    request(app).post('/api/documents/issued').set('Authorization', token).send(issueBody(data));

  it('reserves a new template to the director', async () => {
    for (const person of [secretary, admin]) {
      const res = await issue(person.token).expect(403);
      expect(res.body.error.code).toBe('NOT_DELEGABLE');
    }
    await issue(director.token).expect(201);
  });

  it('lets the secretary and the admin issue once the director allows it', async () => {
    const res = await allow(director.token, true).expect(200);
    expect(res.body.data.delegable).toBe(true);

    await issue(secretary.token).expect(201);

    await allow(director.token, false).expect(200);
    await issue(admin.token).expect(403);
  });

  const publish = (token: string) =>
    request(app)
      .post(`/api/documents/templates/${templateId}/publish`)
      .set('Authorization', token)
      .send({ note: 'Texte modifié' })
      .expect(201);
  const activate = (token: string, version: number) =>
    request(app)
      .post(`/api/documents/templates/${templateId}/activate`)
      .set('Authorization', token)
      .send({ version })
      .expect(200);

  it('withdraws the permission when the secretary publishes a change', async () => {
    await allow(director.token, true).expect(200);

    await publish(secretary.token);

    // Otherwise she could rewrite an open template into any document and sign it.
    await issue(secretary.token).expect(403);
    await issue(director.token).expect(201);
  });

  it('withdraws it when the secretary switches to another version', async () => {
    await publish(director.token);
    await allow(director.token, true).expect(200);

    const res = await activate(secretary.token, 1);

    expect(res.body.data.delegable).toBe(false);
    await issue(secretary.token).expect(403);
  });

  it('keeps the permission when the director publishes or switches version', async () => {
    await allow(director.token, true).expect(200);

    await publish(director.token);
    const res = await activate(director.token, 1);

    expect(res.body.data.delegable).toBe(true);
    await issue(secretary.token).expect(201);
  });

  it('only lets the director decide', async () => {
    await allow(secretary.token, true).expect(403);
    await allow(admin.token, true).expect(403);
  });

  it('does not copy the permission to a duplicated template', async () => {
    await allow(director.token, true).expect(200);
    // A school keeps one bulletin: archive it so a copy can be made.
    const copy = await request(app)
      .post('/api/documents/templates')
      .set('Authorization', secretary.token)
      .send({ documentType: 'free', name: 'Lettre', layout: letter })
      .expect(201);

    expect(copy.body.data.delegable).toBe(false);
  });

  it.each([
    ['director', 'Le Directeur'],
    ['secretary', 'Pour le Directeur et par délégation, la Secrétaire'],
    ['admin', 'Pour le Directeur et par délégation, l’Administrateur'],
  ] as const)('signs for the %s with their title and name', async (role, title) => {
    const person = { director, secretary, admin }[role];

    await expect(signerOf({ id: person.id, role })).resolves.toEqual({ title, name: person.name });
  });
});

const letter = {
  format: 1,
  page: {},
  theme: {},
  blocks: [{ type: 'richText', content: [{ type: 'paragraph' }] }],
};
