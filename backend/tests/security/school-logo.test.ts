import request from 'supertest';
import sharp from 'sharp';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import { subSchoolLogos } from '@/db/schema';
import { applyCloudChanges } from '@/lib/school-server/apply-cloud-changes';
import { SchoolServersService } from '@/modules/school-servers/school-servers.service';
import { pendingChanges } from '@/modules/school-servers/sync-journal';
import { bearer } from '../setup/auth';
import { createAdminIn, createSubSchool, createTenant, type Tenant } from '../setup/factories';

const app = createApp();
const servers = new SchoolServersService();

/** A flat picture of the given size, in the given format. */
const picture = (width: number, height: number, format: 'png' | 'jpeg' | 'webp' = 'png') => {
  const image = sharp({
    create: { width, height, channels: 4, background: { r: 11, g: 110, b: 79, alpha: 1 } },
  });
  return image[format]().toBuffer();
};

describe("a campus's logo", () => {
  let tenant: Tenant;

  const as = (role: string, scope: Tenant = tenant) =>
    bearer({
      id: crypto.randomUUID(),
      role: role as never,
      schoolId: scope.schoolId,
      subSchoolId: scope.subSchoolId,
    });
  const upload = (
    auth: string,
    body: Buffer | string,
    type = 'image/png',
    id = tenant.subSchoolId,
  ) =>
    request(app)
      .put(`/api/sub-schools/${id}/logo`)
      .set('Authorization', auth)
      .set('Content-Type', type)
      .send(body);
  const read = (id = tenant.subSchoolId, query = '') =>
    request(app)
      .get(`/api/sub-schools/${id}/logo${query}`)
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      });
  const stored = async (id = tenant.subSchoolId) =>
    (await db.select().from(subSchoolLogos).where(eq(subSchoolLogos.subSchoolId, id)))[0];

  beforeEach(async () => {
    tenant = await createTenant();
  });

  describe('the picture', () => {
    it('is reduced to 256 px and kept as a PNG, whatever format came in', async () => {
      for (const [format, type] of [
        ['png', 'image/png'],
        ['jpeg', 'image/jpeg'],
        ['webp', 'image/webp'],
      ] as const) {
        await upload(as('director'), await picture(600, 400, format), type).expect(200);

        const res = await read();
        expect(res.status).toBe(200);
        expect(res.headers['content-type']).toBe('image/png');
        const meta = await sharp(res.body as Buffer).metadata();
        expect(meta).toMatchObject({ format: 'png', width: 256, height: 171 });
      }
    });

    it('is not enlarged when it is already small', async () => {
      await upload(as('director'), await picture(80, 60)).expect(200);
      const meta = await sharp((await read()).body as Buffer).metadata();
      expect([meta.width, meta.height]).toEqual([80, 60]);
    });

    it('is served to anyone, with a long cache for a versioned address, and to other origins', async () => {
      const sent = await upload(as('director'), await picture(300, 300)).expect(200);
      const version = sent.body.data.logoVersion as number;
      expect(version).toBeGreaterThan(0);

      const res = await read(tenant.subSchoolId, `?v=${version}`);
      expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable');
      expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
      expect((await read()).headers['cache-control']).toBe('public, max-age=300');
    });

    it('is a 404 when the campus has none, and a 400 for an id that is not one', async () => {
      await read().expect(404);
      await read('not-an-id').expect(400);
    });
  });

  describe('who may change it', () => {
    it.each(['director', 'admin'])(
      'lets the %s of the campus set it and remove it',
      async (role) => {
        const sent = await upload(as(role), await picture(100, 100)).expect(200);
        expect(sent.body.data.logoVersion).toEqual(expect.any(Number));
        expect((await stored())?.mime).toBe('image/png');

        const removed = await request(app)
          .delete(`/api/sub-schools/${tenant.subSchoolId}/logo`)
          .set('Authorization', as(role))
          .expect(200);
        expect(removed.body.data.logoVersion).toBeNull();
        expect(await stored()).toBeUndefined();
        await read().expect(404);
      },
    );

    it.each(['secretary', 'teacher', 'student', 'parent', 'worker'])(
      'refuses the %s',
      async (role) => {
        await upload(as(role), await picture(100, 100)).expect(403);
        await request(app)
          .delete(`/api/sub-schools/${tenant.subSchoolId}/logo`)
          .set('Authorization', as(role))
          .expect(403);
        expect(await stored()).toBeUndefined();
      },
    );

    it('needs an account to change it', async () => {
      await request(app)
        .put(`/api/sub-schools/${tenant.subSchoolId}/logo`)
        .set('Content-Type', 'image/png')
        .send(await picture(100, 100))
        .expect(401);
    });

    it('refuses the director of another school and of a sibling campus', async () => {
      const other = await createTenant();
      await upload(as('director', other), await picture(100, 100)).expect(403);

      const sibling = await createSubSchool(tenant.schoolId);
      await upload(as('director'), await picture(100, 100), 'image/png', sibling).expect(403);
      expect(await stored()).toBeUndefined();
      expect(await stored(sibling)).toBeUndefined();
    });
  });

  describe('what it refuses', () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>';

    it.each([
      ['an SVG, even sent as a PNG', svg, 'image/png', 400, 415],
      ['an SVG sent as such', svg, 'image/svg+xml', 415, 415],
      ['a GIF', 'GIF89a', 'image/gif', 415, 415],
      ['a text file sent as a PNG', 'not a picture at all', 'image/png', 400, 400],
      ['an empty body', '', 'image/png', 415, 415],
      ['a PDF', '%PDF-1.4', 'application/pdf', 415, 415],
    ])('%s', async (_name, body, type, ...statuses) => {
      const res = await upload(as('director'), Buffer.from(body), type);
      expect(statuses).toContain(res.status);
      expect(await stored()).toBeUndefined();
    });

    it('a picture over 2 MB', async () => {
      await upload(as('director'), Buffer.alloc(3 * 1024 * 1024, 1)).expect(413);
      expect(await stored()).toBeUndefined();
    });

    it('a picture of too many pixels, even when it is small as a file', async () => {
      await upload(as('director'), await picture(6000, 6000)).expect(400);
      expect(await stored()).toBeUndefined();
    });

    it('anything else in its place when it fails: the previous logo stays', async () => {
      await upload(as('director'), await picture(100, 100)).expect(200);
      const before = (await stored())?.data;
      await upload(as('director'), Buffer.from('not a picture at all')).expect(400);
      expect((await stored())?.data.equals(before as Buffer)).toBe(true);
    });
  });

  it('comes with the campus as a version, never as a picture', async () => {
    await upload(as('director'), await picture(100, 100)).expect(200);

    const list = await request(app)
      .get(`/api/sub-schools?schoolId=${tenant.schoolId}`)
      .set('Authorization', as('teacher'))
      .expect(200);
    expect(list.body.data[0]).toMatchObject({
      id: tenant.subSchoolId,
      logoVersion: expect.any(Number),
    });
    // The response wraps the list in `data`; no campus of it carries a `data` of its own.
    expect(JSON.stringify(list.body.data)).not.toContain('"data"');
    expect(list.body.data[0]).not.toHaveProperty('data');
  });

  it('is kept as a small PNG by the database itself', async () => {
    const row = { subSchoolId: tenant.subSchoolId };
    await expect(
      db.insert(subSchoolLogos).values({ ...row, mime: 'image/jpeg', data: Buffer.from('x') }),
    ).rejects.toThrow();
    await expect(
      db
        .insert(subSchoolLogos)
        .values({ ...row, mime: 'image/png', data: Buffer.alloc(300 * 1024) }),
    ).rejects.toThrow();
  });

  describe("on the campus's own server", () => {
    async function withServer() {
      const { user: admin } = await createAdminIn(tenant.subSchoolId);
      const { code } = await servers.generateCode(tenant.subSchoolId, admin.id);
      return servers.activate({ code });
    }

    it('goes down when it is set, and when it is removed', async () => {
      const server = await withServer();
      await upload(as('director'), await picture(100, 100)).expect(200);
      await request(app)
        .delete(`/api/sub-schools/${tenant.subSchoolId}/logo`)
        .set('Authorization', as('director'))
        .expect(200);

      const { changes } = await pendingChanges(server.serverId);
      const queued = changes.filter((change) => change.table === 'sub_school_logos');
      expect(queued.map((change) => change.op)).toEqual(['upsert', 'delete']);
      expect(queued[0].row.sub_school_id).toBe(tenant.subSchoolId);
    });

    it('arrives as the same picture, and is removed when the cloud removes it', async () => {
      const server = await withServer();
      await upload(as('director'), await picture(100, 100)).expect(200);
      const sent = (await stored())!;
      const { changes } = await pendingChanges(server.serverId);
      const mine = changes.filter((change) => change.table === 'sub_school_logos');

      // This one database plays the school: it has not got the logo yet.
      await db.delete(subSchoolLogos);
      await applyCloudChanges(tenant.subSchoolId, mine.slice(0, 1));
      const arrived = (await stored())!;
      expect(arrived.data.equals(sent.data)).toBe(true);
      expect(arrived.mime).toBe('image/png');

      await applyCloudChanges(tenant.subSchoolId, [
        { ...mine[0], op: 'delete' as const, seq: mine[0].seq + 1 },
      ]);
      expect(await stored()).toBeUndefined();
    });

    it("refuses a logo of another campus than the server's", async () => {
      const server = await withServer();
      await upload(as('director'), await picture(100, 100)).expect(200);
      const { changes } = await pendingChanges(server.serverId);
      const mine = changes.find((change) => change.table === 'sub_school_logos')!;
      const other = await createTenant();

      await expect(applyCloudChanges(other.subSchoolId, [mine])).rejects.toThrow();
    });
  });
});
