import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { configureDocuments } from '@/modules/documents/documents.module';
import { bearer } from '../setup/auth';
import { MemoryFiles, classWithGrades, issueBody, publishedStarter } from '../setup/documents';
import { createTenant, createUser, createWorker, type Tenant } from '../setup/factories';

const app = createApp();

beforeEach(() => {
  configureDocuments({ files: new MemoryFiles(), verifyBaseUrl: 'https://app.example.org' });
});
afterAll(() => configureDocuments({}));

async function staff(tenant: Tenant, role: 'director' | 'secretary') {
  const worker = await createWorker(tenant.subSchoolId);
  const user = await createUser(role, { workerId: worker.id });
  return {
    token: bearer({ id: user.id, role, ...tenant }),
    account: { name: `${worker.firstName} ${worker.lastName}`, role },
  };
}

describe('documents: who issued and who revoked', () => {
  let data: Awaited<ReturnType<typeof classWithGrades>>;
  let director: Awaited<ReturnType<typeof staff>>;
  let secretary: Awaited<ReturnType<typeof staff>>;

  beforeEach(async () => {
    const tenant = await createTenant();
    director = await staff(tenant, 'director');
    secretary = await staff(tenant, 'secretary');
    const template = await publishedStarter(director.token);
    await request(app)
      .post(`/api/documents/templates/${template.id}/delegation`)
      .set('Authorization', director.token)
      .send({ delegable: true })
      .expect(200);
    data = await classWithGrades(tenant);
  });

  const issue = (token: string, extra: object = {}) =>
    request(app)
      .post('/api/documents/issued')
      .set('Authorization', token)
      .send({ ...issueBody(data), ...extra })
      .expect(201);
  const list = async () =>
    (
      await request(app)
        .get('/api/documents/issued')
        .set('Authorization', director.token)
        .expect(200)
    ).body.data as Array<Record<string, unknown>>;

  it('names who issued a document, and nobody as having revoked it', async () => {
    const issued = await issue(secretary.token);

    expect(issued.body.data.issuedByAccount).toEqual(secretary.account);
    expect(await list()).toEqual([
      expect.objectContaining({ issuedByAccount: secretary.account, revokedByAccount: null }),
    ]);
  });

  it('records who revoked it', async () => {
    const { body } = await issue(secretary.token);

    const revoked = await request(app)
      .post(`/api/documents/issued/${body.data.id}/revoke`)
      .set('Authorization', director.token)
      .send({ reason: 'Erreur de note' })
      .expect(200);

    expect(revoked.body.data.revokedByAccount).toEqual(director.account);
    expect(await list()).toEqual([
      expect.objectContaining({
        issuedByAccount: secretary.account,
        revokedByAccount: director.account,
      }),
    ]);
  });

  it('records who revoked a document by correcting it', async () => {
    const first = await issue(director.token);
    await issue(secretary.token, { replaces: { id: first.body.data.id, reason: 'Correction' } });

    const old = (await list()).find((d) => d.id === first.body.data.id);
    expect(old).toMatchObject({ status: 'revoked', revokedByAccount: secretary.account });
  });

  it('keeps the names off the public verification page', async () => {
    const { body } = await issue(secretary.token);

    const res = await request(app).get(`/api/documents/verify/${body.data.id}`).expect(200);

    expect(JSON.stringify(res.body)).not.toContain(secretary.account.name);
  });
});
