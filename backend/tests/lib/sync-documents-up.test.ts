import { mkdtemp, rm } from 'fs/promises';
import { tmpdir } from 'os';
import path from 'path';
import request from 'supertest';
import { asc, eq, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { env } from '@/config/env';
import { db } from '@/db';
import {
  documentNumberSequences,
  documentSignatures,
  issuedDocuments,
  syncOutbox,
  syncSettings,
} from '@/db/schema';
import { downloadFromCloud } from '@/lib/school-server/cloud-files';
import { writeIdentity } from '@/lib/school-server/identity';
import { SyncSender } from '@/lib/school-server/sync-sender';
import { useSyncFiles } from '@/lib/sync/files';
import { configureDocuments } from '@/modules/documents/documents.module';
import { exportCampusSnapshot } from '@/modules/school-servers/campus-snapshot';
import { SchoolServersService } from '@/modules/school-servers/school-servers.service';
import {
  MemoryFiles,
  classWithGrades,
  directorOf,
  issueBody,
  publishedStarter,
} from '../setup/documents';
import { createAdminIn, createTenant, createUser, type Tenant } from '../setup/factories';

const app = createApp();
const servers = new SchoolServersService();

/** Plays the cloud for a sender: each call goes through the real routes. */
function cloudFetch(): typeof fetch {
  return (async (url: string, init: RequestInit = {}) => {
    const { pathname, search } = new URL(url);
    // Nothing for the school to take in: this one database is both sides here.
    if (pathname.endsWith('/changes')) return Response.json({ data: { changes: [] } });
    const method = (init.method ?? 'GET').toLowerCase() as 'get' | 'put' | 'post';
    let call = request(app)[method](`${pathname}${search}`);
    for (const [name, value] of Object.entries((init.headers ?? {}) as Record<string, string>)) {
      call = call.set(name, value);
    }
    const res = await call
      .send(init.body as string | Buffer | undefined)
      .buffer(true)
      .parse((r, done) => {
        const chunks: Buffer[] = [];
        r.on('data', (chunk: Buffer) => chunks.push(chunk));
        r.on('end', () => done(null, Buffer.concat(chunks)));
      });
    const body = res.status === 204 ? null : new Uint8Array(res.body as Buffer);
    return new Response(body, {
      status: res.status,
      headers: { 'content-type': res.headers['content-type'] ?? 'application/json' },
    });
  }) as typeof fetch;
}

let schoolFiles: MemoryFiles;
let cloudFiles: MemoryFiles;

beforeEach(() => {
  schoolFiles = new MemoryFiles();
  cloudFiles = new MemoryFiles();
  // The documents engine writes where the school keeps its files.
  configureDocuments({ files: schoolFiles, verifyBaseUrl: 'https://app.example.org' });
  useSyncFiles(cloudFiles);
});
afterEach(() => useSyncFiles(null));
afterAll(() => configureDocuments({}));

async function campus() {
  const tenant: Tenant = await createTenant();
  const director = await directorOf(tenant);
  const { user: admin } = await createAdminIn(tenant.subSchoolId);
  const { code } = await servers.generateCode(tenant.subSchoolId, admin.id);
  const server = await servers.activate({ code });
  await publishedStarter(director).catch(() => null);
  return { tenant, director, admin, server };
}

const issue = (director: string, data: Awaited<ReturnType<typeof classWithGrades>>) =>
  request(app).post('/api/documents/issued').set('Authorization', director).send(issueBody(data));

describe('where documents are issued (ADR-011)', () => {
  it('is the school: the cloud refuses to issue for a campus that has a server', async () => {
    const c = await campus();
    const data = await classWithGrades(c.tenant);

    const res = await issue(c.director, data).expect(409);

    expect(res.body.error).toMatchObject({ code: 'AT_SCHOOL' });
    expect(await db.select().from(issuedDocuments)).toEqual([]);
  });

  it('is the cloud for a campus without one', async () => {
    const tenant = await createTenant();
    const director = await directorOf(tenant);
    await publishedStarter(director);

    await issue(director, await classWithGrades(tenant)).expect(201);
  });

  it('lets the school issue, and records the document, its numbering and its signature', async () => {
    const c = await campus();
    const data = await classWithGrades(c.tenant);
    await db.insert(syncSettings).values({ key: 'outbox', value: 'on' });

    const doc = (await issue(c.director, data).expect(201)).body.data;
    const signer = await createUser('director');
    await db.insert(documentSignatures).values({
      documentType: 'bulletin',
      documentId: doc.id,
      subSchoolId: c.tenant.subSchoolId,
      signedByUserId: signer.id,
      signedByRole: 'director',
      contentHash: 'a'.repeat(64),
    });

    const queued = (await db.select().from(syncOutbox)).map((e) => e.tableName);
    expect(queued).toEqual(
      expect.arrayContaining([
        'issued_documents',
        'document_number_sequences',
        'document_signatures',
      ]),
    );
  });
});

describe("a school's documents reach the cloud with their PDF (ADR-012 point 1)", () => {
  /** A document issued at the school, then the cloud's copy of everything removed. */
  async function issuedAtSchool() {
    const c = await campus();
    const data = await classWithGrades(c.tenant);
    await db.insert(syncSettings).values({ key: 'outbox', value: 'on' });
    const doc = (await issue(c.director, data).expect(201)).body.data as {
      id: string;
      number: string;
    };
    const [row] = await db.select().from(issuedDocuments).where(eq(issuedDocuments.id, doc.id));
    const pdf = await schoolFiles.get(row.pdfKey);
    // The cloud knows none of it yet, and, unlike the school, records nothing in an outbox.
    await db.delete(syncSettings);
    await db.execute(sql`SET session_replication_role = replica`);
    await db.execute(sql`DELETE FROM issued_documents; DELETE FROM document_number_sequences`);
    await db.execute(sql`SET session_replication_role = origin`);
    return { c, doc, row, pdf };
  }
  const sender = (c: Awaited<ReturnType<typeof campus>>) =>
    new SyncSender(
      {
        cloudUrl: 'https://cloud.test',
        serverId: c.server.serverId,
        subSchoolId: c.server.subSchoolId,
        token: c.server.token,
        activatedAt: '2026-11-30T00:00:00.000Z',
      },
      cloudFetch(),
      schoolFiles,
    );

  it('sends the PDF first, then the document, and its numbering', async () => {
    const { c, doc, row, pdf } = await issuedAtSchool();

    expect(await sender(c).runOnce()).toBe('empty');

    const [arrived] = await db.select().from(issuedDocuments).where(eq(issuedDocuments.id, doc.id));
    expect(arrived).toMatchObject({ number: doc.number, pdfKey: row.pdfKey });
    expect(Array.from(await cloudFiles.get(row.pdfKey))).toEqual(Array.from(pdf));
    const [numbering] = await db.select().from(documentNumberSequences);
    expect(numbering.lastNumber).toBe(1);
    expect(
      (
        await db
          .select()
          .from(syncOutbox)
          .where(eq(syncOutbox.sentAt, sql`null`))
      ).length,
    ).toBe(0);
  });

  it('can be sent again without harm', async () => {
    const { c, row } = await issuedAtSchool();
    await sender(c).runOnce();
    await db.update(syncOutbox).set({ sentAt: null });

    expect(await sender(c).runOnce()).toBe('empty');

    expect(await db.select().from(issuedDocuments)).toHaveLength(1);
    expect(cloudFiles.objects.size).toBe(1);
    expect(cloudFiles.objects.has(row.pdfKey)).toBe(true);
  });

  it('stops with the reason when the PDF is missing at the school, and sends nothing', async () => {
    const { c, row } = await issuedAtSchool();
    schoolFiles.objects.delete(row.pdfKey);
    const s = sender(c);

    expect(await s.runOnce()).toBe('blocked');

    expect((await s.status()).lastError).toContain('manque');
    expect(await db.select().from(issuedDocuments)).toEqual([]);
  });

  it('refuses a document whose PDF did not arrive', async () => {
    const { c, row } = await issuedAtSchool();
    const entry = (await db.select().from(syncOutbox).orderBy(asc(syncOutbox.seq))).find(
      (e) => e.tableName === 'issued_documents',
    )!;

    const res = await request(app)
      .post('/api/school-servers/sync')
      .set('Authorization', `Server ${c.server.token}`)
      .send({
        entries: [
          {
            seq: entry.seq,
            table: entry.tableName,
            rowId: entry.rowId,
            op: entry.op,
            row: entry.row,
            version: entry.version,
          },
        ],
      })
      .expect(409);

    expect(res.body.error.message).toContain(row.pdfKey);
    expect(await db.select().from(issuedDocuments)).toEqual([]);
  });

  it("takes only a campus's own PDFs, and only PDFs", async () => {
    const c = await campus();
    const other = await campus();
    const key = (campusOf: typeof c) =>
      `documents/${campusOf.tenant.schoolId}/${campusOf.tenant.subSchoolId}/bulletin/${crypto.randomUUID()}.pdf`;
    const put = (token: string, k: string, body: Buffer) =>
      request(app)
        .put(`/api/school-servers/files?key=${encodeURIComponent(k)}`)
        .set('Authorization', `Server ${token}`)
        .set('Content-Type', 'application/pdf')
        .send(body);
    const pdf = Buffer.from('%PDF-1.7 test');

    await put(c.server.token, key(c), pdf).expect(204);
    await put(c.server.token, key(other), pdf).expect(403);
    await put(c.server.token, `documents/../../etc/${crypto.randomUUID()}.pdf`, pdf).expect(403);
    await put(c.server.token, key(c), Buffer.from('not a pdf')).expect(400);
    expect(cloudFiles.objects.size).toBe(1);
  });

  it("hands a campus its own PDF back, and nobody else's", async () => {
    const c = await campus();
    const other = await campus();
    const mine = `documents/${c.tenant.schoolId}/${c.tenant.subSchoolId}/bulletin/${crypto.randomUUID()}.pdf`;
    await cloudFiles.put(mine, new Uint8Array(Buffer.from('%PDF-1.7 mine')));
    const get = (token: string, k: string) =>
      request(app)
        .get(`/api/school-servers/files?key=${encodeURIComponent(k)}`)
        .set('Authorization', `Server ${token}`);

    expect((await get(c.server.token, mine).expect(200)).headers['cache-control']).toBe('no-store');
    await get(other.server.token, mine).expect(403);
    await get(c.server.token, mine.replace(/[0-9a-f]{8}\.pdf$/, '00000000.pdf')).expect(404);
  });

  it('carries the numbering and the documents already issued in the first export', async () => {
    const tenant = await createTenant();
    const director = await directorOf(tenant);
    await publishedStarter(director);
    await issue(director, await classWithGrades(tenant)).expect(201);
    const { user: admin } = await createAdminIn(tenant.subSchoolId);
    const { code } = await servers.generateCode(tenant.subSchoolId, admin.id);
    const server = await servers.activate({ code });

    const snapshot = await exportCampusSnapshot({
      id: server.serverId,
      subSchoolId: tenant.subSchoolId,
    });

    expect(snapshot.tables.document_number_sequences).toHaveLength(1);
    expect(snapshot.tables.issued_documents).toHaveLength(1);
  });
});

describe('an old PDF the school does not have', () => {
  let dir: string;
  let previous: string;
  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'ecolinga-identity-'));
    previous = env.SERVER_IDENTITY_FILE;
    (env as { SERVER_IDENTITY_FILE: string }).SERVER_IDENTITY_FILE = path.join(dir, 'id.json');
  });
  afterEach(async () => {
    (env as { SERVER_IDENTITY_FILE: string }).SERVER_IDENTITY_FILE = previous;
    await rm(dir, { recursive: true, force: true });
  });

  it('is fetched from the cloud with the server identity', async () => {
    await writeIdentity(env.SERVER_IDENTITY_FILE, {
      cloudUrl: 'https://cloud.test',
      serverId: 's',
      subSchoolId: 'c',
      token: 'tok',
      activatedAt: '2026-11-30T00:00:00.000Z',
    });
    const seen: { url: string; auth: string }[] = [];
    const fake = (async (url: string, init: RequestInit) => {
      seen.push({ url, auth: (init.headers as Record<string, string>).Authorization });
      return new Response(Buffer.from('%PDF-1.7 old'));
    }) as typeof fetch;

    const bytes = await downloadFromCloud('documents/a/b/bulletin/x.pdf', fake);

    expect(Buffer.from(bytes).toString()).toBe('%PDF-1.7 old');
    expect(seen).toEqual([
      {
        url: 'https://cloud.test/api/school-servers/files?key=documents%2Fa%2Fb%2Fbulletin%2Fx.pdf',
        auth: 'Server tok',
      },
    ]);
  });

  it('says so when the server is not set up', async () => {
    await expect(downloadFromCloud('documents/a/b/bulletin/x.pdf')).rejects.toThrow('not set up');
  });
});
