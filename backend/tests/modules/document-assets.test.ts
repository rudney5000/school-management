import request from 'supertest';
import sharp from 'sharp';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { bulletinOfficielRdc } from '@school-hub/documents';
import { createApp } from '@/app';
import { configureDocuments } from '@/modules/documents/documents.module';
import { bearer } from '../setup/auth';
import { MemoryFiles, directorOf, publishedStarter } from '../setup/documents';
import { createTenant, createUser, type Tenant } from '../setup/factories';

const app = createApp();

/** A white page with a dark stroke: what a phone makes of a signature on paper. */
const scan = (width = 300, height = 120) =>
  sharp({ create: { width, height, channels: 3, background: '#ffffff' } })
    .composite([
      {
        input: {
          create: { width: 100, height: 8, channels: 3, background: '#1e3a5f' },
        },
        left: 40,
        top: 50,
      },
    ])
    .png()
    .toBuffer();

describe('the images of a school for its documents', () => {
  let files: MemoryFiles;
  let tenant: Tenant;
  let director: string;

  const upload = (token: string, kind: string, body: Buffer, type = 'image/png') =>
    request(app)
      .post(`/api/documents/assets?kind=${kind}`)
      .set('Authorization', token)
      .set('Content-Type', type)
      .send(body);

  beforeEach(async () => {
    files = new MemoryFiles();
    configureDocuments({ files, verifyBaseUrl: 'https://app.example.org' });
    tenant = await createTenant();
    director = await directorOf(tenant);
  });

  afterAll(() => configureDocuments({}));

  it('keeps an uploaded image as a PNG and lists it by kind', async () => {
    const res = await upload(director, 'stamp', await scan()).expect(201);
    expect(res.body.data).toMatchObject({ kind: 'stamp', width: 300, height: 120 });
    expect([...files.objects.keys()]).toEqual([
      expect.stringMatching(new RegExp(`^template-assets/${tenant.schoolId}/.+\\.png$`)),
    ]);

    await upload(director, 'signature', await scan()).expect(201);
    const stamps = await request(app)
      .get('/api/documents/assets?kind=stamp')
      .set('Authorization', director)
      .expect(200);
    expect(stamps.body.data.map((a: { kind: string }) => a.kind)).toEqual(['stamp']);
    const all = await request(app)
      .get('/api/documents/assets')
      .set('Authorization', director)
      .expect(200);
    expect(all.body.data).toHaveLength(2);
  });

  it('makes the white of a scanned stamp transparent, and leaves the ink', async () => {
    const res = await upload(director, 'signature', await scan()).expect(201);
    const content = await request(app)
      .get(`/api/documents/assets/${res.body.data.id}/content`)
      .set('Authorization', director)
      .expect(200)
      .expect('Content-Type', /image\/png/)
      .buffer(true)
      .parse((r, done) => {
        const chunks: Buffer[] = [];
        r.on('data', (chunk: Buffer) => chunks.push(chunk));
        r.on('end', () => done(null, Buffer.concat(chunks)));
      });
    const { data, info } = await sharp(content.body as Buffer)
      .raw()
      .toBuffer({ resolveWithObject: true });
    const alphaAt = (x: number, y: number) => data[(y * info.width + x) * info.channels + 3];
    expect(alphaAt(2, 2), 'the paper').toBe(0);
    expect(alphaAt(90, 54), 'the ink').toBe(255);
  });

  it('keeps the transparency of an image that already has some, and does not touch a logo', async () => {
    const transparent = await sharp({
      create: {
        width: 50,
        height: 50,
        channels: 4,
        background: { r: 255, g: 255, b: 255, alpha: 0 },
      },
    })
      .png()
      .toBuffer();
    const stamp = await upload(director, 'stamp', transparent).expect(201);
    expect(stamp.body.data.width).toBe(50);

    const logo = await upload(director, 'logo', await scan()).expect(201);
    const bytes = files.objects.get(
      [...files.objects.keys()].find((key) => key.includes(logo.body.data.id))!,
    )!;
    const { data, info } = await sharp(Buffer.from(bytes))
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect(data[info.channels - 1], 'a logo keeps its white').toBe(255);
  });

  it('reduces a big picture to what a page prints', async () => {
    const big = await sharp({
      create: { width: 3000, height: 1500, channels: 3, background: '#cc3333' },
    })
      .jpeg()
      .toBuffer();
    const res = await upload(director, 'stamp', big, 'image/jpeg').expect(201);
    expect(res.body.data.width).toBe(600);
    expect(res.body.data.height).toBe(300);
  });

  it('keeps a page background as a light JPEG, reduced to what a page prints', async () => {
    const photo = await sharp({
      create: { width: 3000, height: 4200, channels: 3, background: '#f4ecd8' },
    })
      .jpeg()
      .toBuffer();
    const res = await upload(director, 'background', photo, 'image/jpeg').expect(201);
    expect(res.body.data).toMatchObject({ kind: 'background', width: 1714, height: 2400 });
    const key = [...files.objects.keys()].find((k) => k.includes(res.body.data.id))!;
    expect(key.endsWith('.jpg')).toBe(true);
    const meta = await sharp(Buffer.from(files.objects.get(key)!)).metadata();
    expect(meta.format).toBe('jpeg');
  });

  it('refuses what is not a picture, an SVG, and a body that is not an image', async () => {
    await upload(director, 'stamp', Buffer.from('not an image'), 'image/png').expect(400);
    await upload(
      director,
      'stamp',
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>'),
      'image/svg+xml',
    ).expect(415);
    await request(app)
      .post('/api/documents/assets?kind=stamp')
      .set('Authorization', director)
      .send({ kind: 'stamp' })
      .expect(415);
    await request(app)
      .post('/api/documents/assets?kind=wallpaper')
      .set('Authorization', director)
      .set('Content-Type', 'image/png')
      .send(await scan())
      .expect(400);
    expect(files.objects.size).toBe(0);
  });

  it('is for the people who design templates, and each school sees only its own', async () => {
    const image = await scan();
    const secretary = bearer({
      id: (await createUser('secretary')).id,
      role: 'secretary',
      schoolId: tenant.schoolId,
      subSchoolId: tenant.subSchoolId,
    });
    await upload(secretary, 'stamp', image).expect(201);

    const teacher = bearer({
      id: (await createUser('teacher')).id,
      role: 'teacher',
      schoolId: tenant.schoolId,
      subSchoolId: tenant.subSchoolId,
    });
    await upload(teacher, 'stamp', image).expect(403);
    await request(app).get('/api/documents/assets').set('Authorization', teacher).expect(403);
    await request(app).post('/api/documents/assets?kind=stamp').expect(401);

    const other = await directorOf(await createTenant());
    const list = await request(app)
      .get('/api/documents/assets')
      .set('Authorization', other)
      .expect(200);
    expect(list.body.data).toEqual([]);
  });

  describe('on a document', () => {
    const withStamp = (id: string) => ({
      ...bulletinOfficielRdc.layout,
      blocks: bulletinOfficielRdc.layout.blocks.map((block) =>
        block.type === 'signatures'
          ? {
              ...block,
              slots: block.slots.map((slot, i) =>
                i === block.slots.length - 1
                  ? { ...slot, stamp: `asset:${id}`, signature: `asset:${id}` }
                  : slot,
              ),
            }
          : block,
      ),
    });
    const imagesOf = async (token: string, templateId: string, layout?: object) => {
      const res = await request(app)
        .post(`/api/documents/templates/${templateId}/preview`)
        .set('Authorization', token)
        .send(layout ? { layout } : {})
        .buffer(true)
        .parse((r, done) => {
          const chunks: Buffer[] = [];
          r.on('data', (chunk: Buffer) => chunks.push(chunk));
          r.on('end', () => done(null, Buffer.concat(chunks)));
        })
        .expect(200);
      return ((res.body as Buffer).toString('latin1').match(/\/Subtype \/Image/g) ?? []).length;
    };

    it('prints the stamp and the signature the school uploaded', async () => {
      const template = await publishedStarter(director);
      const asset = (await upload(director, 'stamp', await scan()).expect(201)).body.data;

      const before = await imagesOf(director, template.id);
      const after = await imagesOf(director, template.id, withStamp(asset.id));
      expect(after).toBeGreaterThan(before);
    });

    it('prints a page background, and keeps it while a template uses it', async () => {
      const template = await publishedStarter(director);
      const photo = await sharp({
        create: { width: 400, height: 560, channels: 3, background: '#fbf6e6' },
      })
        .jpeg()
        .toBuffer();
      const asset = (await upload(director, 'background', photo, 'image/jpeg').expect(201)).body
        .data;
      const layout = {
        ...bulletinOfficielRdc.layout,
        page: { ...bulletinOfficielRdc.layout.page, background: `asset:${asset.id}` },
      };

      const before = await imagesOf(director, template.id);
      expect(await imagesOf(director, template.id, layout)).toBeGreaterThan(before);

      await request(app)
        .put(`/api/documents/templates/${template.id}/draft`)
        .set('Authorization', director)
        .send({ layout })
        .expect(200);
      await request(app)
        .delete(`/api/documents/assets/${asset.id}`)
        .set('Authorization', director)
        .expect(409);
    });

    it('refuses a layout that uses the image of another school', async () => {
      const template = await publishedStarter(director);
      const other = await directorOf(await createTenant());
      const foreign = (await upload(other, 'stamp', await scan()).expect(201)).body.data;

      const res = await request(app)
        .post(`/api/documents/templates/${template.id}/preview`)
        .set('Authorization', director)
        .send({ layout: withStamp(foreign.id) })
        .expect(400);
      expect(JSON.stringify(res.body)).toContain('UNKNOWN_ASSET');
      await request(app)
        .get(`/api/documents/assets/${foreign.id}/content`)
        .set('Authorization', director)
        .expect(404);
    });

    it('deletes an image nothing uses, and keeps one a template still points to', async () => {
      const template = await publishedStarter(director);
      const used = (await upload(director, 'stamp', await scan()).expect(201)).body.data;
      const spare = (await upload(director, 'stamp', await scan()).expect(201)).body.data;

      await request(app)
        .put(`/api/documents/templates/${template.id}/draft`)
        .set('Authorization', director)
        .send({ layout: withStamp(used.id) })
        .expect(200);
      const refused = await request(app)
        .delete(`/api/documents/assets/${used.id}`)
        .set('Authorization', director)
        .expect(409);
      expect(refused.body.error.code).toBe('CONFLICT');

      const before = files.objects.size;
      await request(app)
        .delete(`/api/documents/assets/${spare.id}`)
        .set('Authorization', director)
        .expect(204);
      expect(files.objects.size).toBe(before - 1);
      await request(app)
        .get(`/api/documents/assets/${spare.id}/content`)
        .set('Authorization', director)
        .expect(404);

      // Published, then taken out of the draft: the version still prints it, so it stays.
      await request(app)
        .post(`/api/documents/templates/${template.id}/publish`)
        .set('Authorization', director)
        .send({ note: 'avec tampon' })
        .expect(201);
      await request(app)
        .put(`/api/documents/templates/${template.id}/draft`)
        .set('Authorization', director)
        .send({ layout: bulletinOfficielRdc.layout })
        .expect(200);
      await request(app)
        .delete(`/api/documents/assets/${used.id}`)
        .set('Authorization', director)
        .expect(409);
    });
  });
});
