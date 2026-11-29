import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bearer } from '../setup/auth';
import { createAdminIn, createTenant } from '../setup/factories';

const LIVEKIT_SETTINGS = ['LIVEKIT_URL', 'LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET'];

/**
 * The app as a school's local server runs it: no LiveKit (ADR-010 D7). The
 * settings are left empty rather than removed, as in a .env with `NAME=`.
 */
async function appWithoutLivekit() {
  vi.resetModules();
  for (const name of LIVEKIT_SETTINGS) vi.stubEnv(name, '');
  const { createApp } = await import('@/app');
  return createApp();
}

async function adminSession() {
  const tenant = await createTenant();
  const { user } = await createAdminIn(tenant.subSchoolId);
  const auth = bearer({
    id: user.id,
    role: 'admin',
    schoolId: tenant.schoolId,
    subSchoolId: tenant.subSchoolId,
  });
  return { auth, subSchoolId: tenant.subSchoolId };
}

// Each test imports the whole app afresh: slow when cold.
describe('running without LiveKit', { timeout: 30_000 }, () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('refuses to open a video call, with a clear answer instead of a crash', async () => {
    const app = await appWithoutLivekit();

    const admin = await adminSession();
    const response = await request(app)
      .post('/api/video-calls')
      .query({ subSchoolId: admin.subSchoolId })
      .set('Authorization', admin.auth)
      .send({})
      .expect(503);

    expect(response.body.error.code).toBe('VIDEO_UNAVAILABLE');
  });

  it('still opens video calls when LiveKit is configured', async () => {
    vi.resetModules();
    const { createApp } = await import('@/app');

    const admin = await adminSession();
    await request(createApp())
      .post('/api/video-calls')
      .query({ subSchoolId: admin.subSchoolId })
      .set('Authorization', admin.auth)
      .send({})
      .expect(201);
  });

  it('refuses half of the LiveKit settings, naming the missing ones', async () => {
    vi.resetModules();
    vi.stubEnv('LIVEKIT_API_SECRET', '');
    delete process.env.LIVEKIT_API_SECRET;

    await expect(import('@/config/env')).rejects.toThrow(/LIVEKIT_API_SECRET is required/);
  });
});
