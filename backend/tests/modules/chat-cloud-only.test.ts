import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/db';
import { conversationMembers, conversations } from '@/db/schema';
import { bearer } from '../setup/auth';
import {
  createAdminIn,
  createClass,
  createEnrollment,
  createStudent,
  createTenant,
  createUser,
} from '../setup/factories';

async function appWith(settings: Record<string, string>) {
  vi.resetModules();
  for (const [name, value] of Object.entries(settings)) vi.stubEnv(name, value);
  const { createApp } = await import('@/app');
  return createApp();
}

const someone = () =>
  bearer({
    id: crypto.randomUUID(),
    role: 'teacher',
    schoolId: crypto.randomUUID(),
    subSchoolId: crypto.randomUUID(),
  });
const some = crypto.randomUUID();

/** The chat, video calls, live classes, school fees, school cards and council decisions: cloud-only (ADR-011, ADR-010 D7). */
const ROUTES = [
  ['get', '/api/chats'],
  ['post', `/api/chats/${some}/messages`],
  ['post', '/api/video-calls'],
  ['post', `/api/video-calls/${some}/join`],
  ['get', '/api/live-sessions'],
  ['get', `/api/fees/classes/${some}`],
  ['post', `/api/fees/students/${some}/payments`],
  ['post', '/api/cards/issue'],
  ['get', `/api/cards/classes/${some}`],
  ['put', `/api/council/periods/${some}/students/${some}`],
  ['post', `/api/live-sessions/${some}/join`],
] as const;

// Each test imports the whole app afresh: slow when cold.
describe("the chat and video, on a school's server", { timeout: 30_000 }, () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it.each(ROUTES)('refuses %s %s, pointing to the cloud', async (method, path) => {
    const app = await appWith({ DEPLOYMENT_MODE: 'school' });

    const res = await request(app)[method](path).set('Authorization', someone()).send({});

    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({ code: 'CLOUD_ONLY' });
  });

  it.each(ROUTES)('leaves %s %s to the cloud', async (method, path) => {
    const app = await appWith({});

    const res = await request(app)[method](path).set('Authorization', someone()).send({});

    expect(res.body.error?.code).not.toBe('CLOUD_ONLY');
  });

  it('adds a parent without making them a chat the cloud would never see', async () => {
    const tenant = await createTenant();
    const { user: admin } = await createAdminIn(tenant.subSchoolId);
    const student = await createStudent(tenant.subSchoolId);
    await createEnrollment(student.id, (await createClass(tenant.subSchoolId)).id);
    const account = await createUser('parent');
    const app = await appWith({ DEPLOYMENT_MODE: 'school' });

    await request(app)
      .post('/api/parents')
      .set(
        'Authorization',
        bearer({
          id: admin.id,
          role: 'admin',
          schoolId: tenant.schoolId,
          subSchoolId: tenant.subSchoolId,
        }),
      )
      .send({
        userId: account.id,
        firstName: 'Mado',
        lastName: 'Kabila',
        email: 'mado@test.local',
        gender: 'female',
        subSchoolId: tenant.subSchoolId,
        studentIds: [student.id],
      })
      .expect(201);

    expect(await db.select().from(conversations)).toEqual([]);
    expect(await db.select().from(conversationMembers)).toEqual([]);
  });
});
