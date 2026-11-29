import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { S3Client } from '@aws-sdk/client-s3';
import { afterEach, describe, expect, it } from 'vitest';
import { initStorage } from '@/config/storage-init';

const BUCKET = 'school-files';

let server: Server | undefined;

/** A minimal S3 server: signed requests manage the bucket, unsigned ones get `anonymousStatus`. */
async function startStorage(options: { bucketExists: boolean; anonymousStatus: number }) {
  const state = { bucketExists: options.bucketExists, creations: 0 };

  server = createServer((req, res) => {
    if (!req.headers.authorization) {
      res.writeHead(options.anonymousStatus).end();
    } else if (req.method === 'HEAD') {
      res.writeHead(state.bucketExists ? 200 : 404).end();
    } else if (req.method === 'PUT') {
      state.bucketExists = true;
      state.creations += 1;
      res.writeHead(200).end();
    } else {
      res.writeHead(500).end();
    }
  });
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));

  const endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const client = new S3Client({
    region: 'us-east-005',
    endpoint,
    forcePathStyle: true,
    credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
  });

  return { state, config: { client, endpoint, bucket: BUCKET } };
}

afterEach(() => {
  server?.close();
  server = undefined;
});

describe('initStorage', () => {
  it('creates the bucket when it is missing', async () => {
    const { state, config } = await startStorage({ bucketExists: false, anonymousStatus: 403 });

    await expect(initStorage(config)).resolves.toEqual({ created: true });
    expect(state.creations).toBe(1);
  });

  it('leaves an existing bucket untouched', async () => {
    const { state, config } = await startStorage({ bucketExists: true, anonymousStatus: 403 });

    await expect(initStorage(config)).resolves.toEqual({ created: false });
    expect(state.creations).toBe(0);
  });

  it('rejects a storage that lets anyone list the files', async () => {
    const { config } = await startStorage({ bucketExists: true, anonymousStatus: 200 });

    await expect(initStorage(config)).rejects.toThrow('anonymous');
  });
});
