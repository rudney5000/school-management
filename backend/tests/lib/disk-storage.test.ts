import { mkdtemp, readFile, rm } from 'fs/promises';
import { tmpdir } from 'os';
import path from 'path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DiskObjectStorage } from '@/lib/storage/disk-object-storage';
import { InvalidStorageToken, StorageTokenSigner } from '@/lib/storage/signed-token';

const SECRET = 'test-access-secret-not-a-real-secret-0000';
const KEY = 'schools/s1/curriculums/c1/3f0c1c9e-8a7b-4c2d-9e1f-0a1b2c3d4e5f.pdf';
const PDF = Buffer.from('%PDF-1.4 a programme');

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'ecolinga-storage-'));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.resetModules();
  await rm(dir, { recursive: true, force: true });
});

describe('storage tokens', () => {
  const signer = new StorageTokenSigner(SECRET);
  const grant = { op: 'get' as const, key: KEY, expiresAt: Date.now() + 60_000 };

  it('gives back the grant of a token it signed', () => {
    expect(signer.verify(signer.sign(grant), 'get')).toEqual(grant);
  });

  it('refuses an altered, expired, foreign or misused token', () => {
    const token = signer.sign(grant);
    const [payload, mac] = token.split('.');
    const otherKey = Buffer.from(JSON.stringify({ ...grant, key: 'schools/s2/x.pdf' })).toString(
      'base64url',
    );

    expect(() => signer.verify(`${otherKey}.${mac}`, 'get')).toThrow(InvalidStorageToken);
    expect(() => signer.verify(`${payload}.${mac}x`, 'get')).toThrow(InvalidStorageToken);
    expect(() => signer.verify(token, 'get', grant.expiresAt + 1)).toThrow(InvalidStorageToken);
    expect(() => new StorageTokenSigner('another-secret').verify(token, 'get')).toThrow(
      InvalidStorageToken,
    );
    expect(() => signer.verify(token, 'put')).toThrow(InvalidStorageToken);
  });
});

describe('disk storage', () => {
  const storageIn = (root: string) =>
    new DiskObjectStorage(root, 'http://api.test', new StorageTokenSigner(SECRET));

  it('writes, reads and deletes files inside its folder', async () => {
    const storage = storageIn(dir);

    await storage.put(KEY, PDF);
    expect(await readFile(path.join(dir, ...KEY.split('/')))).toEqual(PDF);
    expect(Buffer.from(await storage.get(KEY))).toEqual(PDF);

    await storage.delete(KEY);
    await expect(storage.get(KEY)).rejects.toMatchObject({ code: 'ENOENT' });
    // Like S3, deleting what is not there is not an error.
    await expect(storage.delete(KEY)).resolves.toBeUndefined();
  });

  it('refuses any key that could leave its folder', async () => {
    const storage = storageIn(dir);

    for (const key of [
      '../outside.pdf',
      'schools/../../etc/passwd',
      '/etc/passwd',
      'a//b',
      'a\\b',
      '',
    ]) {
      await expect(storage.put(key, PDF), key).rejects.toThrow('Invalid storage key');
      await expect(
        storage.uploadUrl(key, { mimeType: 'application/pdf' }, 60),
        key,
      ).rejects.toThrow('Invalid storage key');
    }
  });
});

// Each test imports the whole app afresh, with the disk settings: slow when cold.
describe('disk storage through the API (STORAGE_DRIVER=disk)', { timeout: 30_000 }, () => {
  async function diskApp() {
    vi.resetModules();
    vi.stubEnv('STORAGE_DRIVER', 'disk');
    vi.stubEnv('STORAGE_DIR', dir);
    vi.stubEnv('API_PUBLIC_URL', 'http://192.168.1.10:3000/');
    const { createApp } = await import('@/app');
    const { storage } = await import('@/config/storage');
    return { app: createApp(), storage };
  }

  const pathOf = (url: string) => new URL(url).pathname;

  it('hands out URLs on the API, and takes and serves the file through them', async () => {
    const { app, storage } = await diskApp();

    const uploadUrl = await storage.uploadUrl(
      KEY,
      { mimeType: 'application/pdf', size: PDF.length },
      300,
    );
    expect(uploadUrl.startsWith('http://192.168.1.10:3000/api/storage/upload/')).toBe(true);

    await request(app)
      .put(pathOf(uploadUrl))
      .set('Content-Type', 'application/pdf')
      .send(PDF)
      .expect(200);
    expect(await readFile(path.join(dir, ...KEY.split('/')))).toEqual(PDF);

    const downloadUrl = await storage.downloadUrl(KEY, 60, { filename: 'Programme 6e.pdf' });
    const response = await request(app)
      .get(pathOf(downloadUrl))
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);

    expect(response.body).toEqual(PDF);
    expect(response.headers['content-type']).toBe('application/pdf');
    expect(response.headers['content-disposition']).toBe(
      "attachment; filename*=UTF-8''Programme%206e.pdf",
    );
    // The frontend runs on another origin and must be able to show it.
    expect(response.headers['cross-origin-resource-policy']).toBe('cross-origin');
  });

  it('refuses an upload of another type or size than signed, or with a bad token', async () => {
    const { app, storage } = await diskApp();
    const uploadUrl = await storage.uploadUrl(
      KEY,
      { mimeType: 'application/pdf', size: PDF.length },
      300,
    );

    await request(app)
      .put(pathOf(uploadUrl))
      .set('Content-Type', 'image/png')
      .send(PDF)
      .expect(403);
    await request(app)
      .put(pathOf(uploadUrl))
      .set('Content-Type', 'application/pdf')
      .send(Buffer.concat([PDF, PDF]))
      .expect(403);
    await request(app)
      .put(`${pathOf(uploadUrl)}x`)
      .set('Content-Type', 'application/pdf')
      .send(PDF)
      .expect(403);

    // A download link does not allow an upload.
    const downloadUrl = await storage.downloadUrl(KEY, 60);
    await request(app)
      .put(pathOf(downloadUrl).replace('/files/', '/upload/'))
      .set('Content-Type', 'application/pdf')
      .send(PDF)
      .expect(403);

    await expect(readFile(path.join(dir, ...KEY.split('/')))).rejects.toMatchObject({
      code: 'ENOENT',
    });
  });

  it('answers 404 for a signed link to a file that is not there', async () => {
    const { app, storage } = await diskApp();

    await request(app)
      .get(pathOf(await storage.downloadUrl(KEY, 60)))
      .expect(404);
  });

  it('serves no storage route when files are in S3', async () => {
    vi.resetModules();
    const { createApp } = await import('@/app');

    await request(createApp()).get('/api/storage/files/anything').expect(404);
  });
});
