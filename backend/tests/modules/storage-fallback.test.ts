import { mkdtemp, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import path from 'path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'ecolinga-storage-'));
});
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
  await rm(dir, { recursive: true, force: true });
});

/** A school's server: files on its disk, set up with an identity. */
async function schoolServer() {
  await writeFile(
    path.join(dir, 'identity.json'),
    JSON.stringify({
      cloudUrl: 'https://cloud.test',
      serverId: 's',
      subSchoolId: 'c',
      token: 'tok',
      activatedAt: '2026-11-30T00:00:00.000Z',
    }),
  );
  vi.resetModules();
  vi.stubEnv('DEPLOYMENT_MODE', 'school');
  vi.stubEnv('STORAGE_DRIVER', 'disk');
  vi.stubEnv('STORAGE_DIR', path.join(dir, 'files'));
  vi.stubEnv('API_PUBLIC_URL', 'http://localhost:3000');
  vi.stubEnv('SERVER_IDENTITY_FILE', path.join(dir, 'identity.json'));
  const { createApp } = await import('@/app');
  const { storageTokens } = await import('@/config/storage');
  const link = (key: string) =>
    `/api/storage/files/${storageTokens.sign({ op: 'get', key, expiresAt: Date.now() + 60_000 })}`;
  return { app: createApp(), link };
}

const KEY = `schools/${crypto.randomUUID()}/curriculums/${crypto.randomUUID()}/${crypto.randomUUID()}.pdf`;

// Each test imports the whole app afresh: slow when cold.
describe('a file a school’s server does not have yet', { timeout: 30_000 }, () => {
  it('is fetched from the cloud once, served, and kept', async () => {
    const { app, link } = await schoolServer();
    const fetched: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      fetched.push(url);
      return new Response(Buffer.from('%PDF-1.7 du cloud'));
    });

    const first = await request(app).get(link(KEY)).expect(200);
    const second = await request(app).get(link(KEY)).expect(200);

    expect(first.headers['content-type']).toBe('application/pdf');
    expect(Buffer.from(first.body).toString()).toBe('%PDF-1.7 du cloud');
    expect(Buffer.from(second.body).toString()).toBe('%PDF-1.7 du cloud');
    expect(fetched).toEqual([
      `https://cloud.test/api/school-servers/files?key=${encodeURIComponent(KEY)}`,
    ]);
    expect((await readFile(path.join(dir, 'files', ...KEY.split('/')))).toString()).toBe(
      '%PDF-1.7 du cloud',
    );
  });

  it('says it is not found when the cloud cannot be reached either', async () => {
    const { app, link } = await schoolServer();
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('fetch failed');
    });

    await request(app).get(link(KEY)).expect(404);
  });

  it('is never fetched in the cloud, where a missing file is just missing', async () => {
    vi.resetModules();
    vi.stubEnv('STORAGE_DRIVER', 'disk');
    vi.stubEnv('STORAGE_DIR', path.join(dir, 'files'));
    vi.stubEnv('API_PUBLIC_URL', 'http://localhost:3000');
    const fetched: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      fetched.push(url);
      return new Response('x');
    });
    const { createApp } = await import('@/app');
    const { storageTokens } = await import('@/config/storage');

    await request(createApp())
      .get(
        `/api/storage/files/${storageTokens.sign({ op: 'get', key: KEY, expiresAt: Date.now() + 60_000 })}`,
      )
      .expect(404);

    expect(fetched).toEqual([]);
  });
});
