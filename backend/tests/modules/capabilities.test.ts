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
      fees: true,
      cards: true,
      council: true,
      photos: true,
      video: true,
      templates: true,
      addresses: [],
    });
  });

  it("offers neither chat nor video on a school's server (ADR-013 D6)", async () => {
    const app = await appWith({ DEPLOYMENT_MODE: 'school' });

    const response = await request(app).get('/api/capabilities').expect(200);

    expect(response.body.data).toMatchObject({
      mode: 'school',
      chat: false,
      fees: false,
      cards: false,
      council: false,
      photos: false,
      video: false,
      templates: false,
    });
    // Its local-network addresses, for the other workstations.
    for (const address of response.body.data.addresses) {
      expect(address).toMatch(/^http:\/\/\d+\.\d+\.\d+\.\d+:\d+$/);
    }
  });

  it('offers no video in the cloud when LiveKit is not set up', async () => {
    const app = await appWith({ LIVEKIT_URL: '', LIVEKIT_API_KEY: '', LIVEKIT_API_SECRET: '' });

    const response = await request(app).get('/api/capabilities').expect(200);

    expect(response.body.data).toMatchObject({ mode: 'cloud', chat: true, video: false });
  });
});

describe('local network addresses', () => {
  it("keeps the PC's real networks, not those of containers or virtual machines", async () => {
    const { localNetworkAddresses } = await import('@/modules/capabilities/capabilities.router');
    const nic = (address: string, internal = false) =>
      ({ address, family: 'IPv4', internal }) as never;

    const addresses = localNetworkAddresses(3000, {
      lo: [nic('127.0.0.1', true)],
      wlan0: [
        nic('192.168.1.10'),
        { address: 'fe80::1', family: 'IPv6', internal: false } as never,
      ],
      Ethernet: [nic('10.0.0.5')],
      docker0: [nic('172.17.0.1')],
      'br-3f2a': [nic('172.20.0.1')],
      'vEthernet (WSL)': [nic('172.28.0.1')],
      vboxnet0: [nic('192.168.56.1')],
      tun0: [nic('10.8.0.2')],
      wg0: [nic('10.66.0.2')],
      'outline-tun1': [nic('10.0.85.5')],
    });

    expect(addresses).toEqual(['http://192.168.1.10:3000', 'http://10.0.0.5:3000']);
  });
});
