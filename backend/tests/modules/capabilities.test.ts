import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';

async function appWith(settings: Record<string, string>) {
  vi.resetModules();
  for (const [name, value] of Object.entries(settings)) vi.stubEnv(name, value);
  const { createApp } = await import('@/app');
  return createApp();
}

// Each test imports the whole app afresh: slow when cold.
describe('GET /api/capabilities', { timeout: 30_000 }, () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('offers chat and video in the cloud, without signing in', async () => {
    const response = await request(await appWith({}))
      .get('/api/capabilities')
      .expect(200);

    expect(response.body.data).toEqual({
      service: 'ecolinga',
      mode: 'cloud',
      chat: true,
      video: true,
    });
  });

  it("offers neither chat nor video on a school's server (ADR-013 D6)", async () => {
    const app = await appWith({ DEPLOYMENT_MODE: 'school' });

    const response = await request(app).get('/api/capabilities').expect(200);

    expect(response.body.data).toMatchObject({ mode: 'school', chat: false, video: false });
  });

  it('offers no video in the cloud when LiveKit is not set up', async () => {
    const app = await appWith({ LIVEKIT_URL: '', LIVEKIT_API_KEY: '', LIVEKIT_API_SECRET: '' });

    const response = await request(app).get('/api/capabilities').expect(200);

    expect(response.body.data).toMatchObject({ mode: 'cloud', chat: true, video: false });
  });
});
