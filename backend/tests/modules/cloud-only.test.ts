import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bearer } from '../setup/auth';

async function appWith(settings: Record<string, string>) {
  vi.resetModules();
  for (const [name, value] of Object.entries(settings)) vi.stubEnv(name, value);
  const { createApp } = await import('@/app');
  return createApp();
}

const director = () =>
  bearer({
    id: crypto.randomUUID(),
    role: 'director',
    schoolId: crypto.randomUUID(),
    subSchoolId: crypto.randomUUID(),
  });
const some = crypto.randomUUID();

/** What only the cloud designs: a school's server has no say in it (ADR-011). */
const WRITES = [
  ['post', '/api/documents/folders'],
  ['patch', `/api/documents/templates/${some}`],
  ['post', `/api/documents/templates/${some}/publish`],
  ['delete', `/api/documents/templates/${some}`],
  ['post', `/api/documents/templates/${some}/delegation`],
  ['post', '/api/documents/policies'],
  ['put', `/api/document-requests/templates/${some}`],
  ['put', '/api/grading'],
  // The colour and the logo of a campus come down to its server, like the rest.
  ['put', `/api/sub-schools/${some}/theme`],
  ['put', `/api/sub-schools/${some}/logo`],
  ['delete', `/api/sub-schools/${some}/logo`],
  // A photo is kept in the cloud: a school's server shows it, it does not change it.
  ['put', `/api/students/${some}/photo`],
  ['delete', `/api/students/${some}/photo`],
  ['put', `/api/teachers/${some}/photo`],
  ['delete', `/api/teachers/${some}/photo`],
  ['put', `/api/parents/${some}/photo`],
  ['delete', `/api/parents/${some}/photo`],
  ['put', '/api/auth/me/photo'],
  ['delete', '/api/auth/me/photo'],
  // A family asks and cancels from home, in the cloud.
  ['post', '/api/document-requests/mine'],
  ['post', `/api/document-requests/mine/${some}/cancel`],
] as const;

// Each test imports the whole app afresh: slow when cold.
describe("what only the cloud changes, on a school's server", { timeout: 30_000 }, () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it.each(WRITES)('refuses %s %s, pointing to the cloud', async (method, path) => {
    const app = await appWith({ DEPLOYMENT_MODE: 'school' });

    const res = await request(app)[method](path).set('Authorization', director()).send({});

    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({ code: 'CLOUD_ONLY' });
  });

  it('still lets the school read them, and issue documents', async () => {
    const app = await appWith({ DEPLOYMENT_MODE: 'school' });

    const read = await request(app)
      .get('/api/documents/templates')
      .set('Authorization', director());
    const issue = await request(app)
      .post('/api/documents/issued')
      .set('Authorization', director())
      .send({});

    expect(read.body.error?.code).not.toBe('CLOUD_ONLY');
    expect(issue.body.error?.code).not.toBe('CLOUD_ONLY');
  });

  it.each(WRITES)('does not touch %s %s in the cloud', async (method, path) => {
    const app = await appWith({});

    const res = await request(app)[method](path).set('Authorization', director()).send({});

    expect(res.body.error?.code).not.toBe('CLOUD_ONLY');
  });
});
