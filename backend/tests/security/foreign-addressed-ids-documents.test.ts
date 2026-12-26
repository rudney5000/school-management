import request from 'supertest';
import sharp from 'sharp';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { configureDocuments } from '@/modules/documents/documents.module';
import { bearer } from '../setup/auth';
import {
  MemoryFiles,
  classWithGrades,
  directorOf,
  issueBody,
  publishedStarter,
} from '../setup/documents';
import { createTenant, createUser, type Tenant } from '../setup/factories';

const app = createApp();

/**
 * The documents of a school, called with their real ids by the director of another school. The
 * engine decides by the school of the actor, so each of these must answer "not found" or "not
 * allowed", while the owner is served: the control is what makes a refusal mean something.
 */
describe('the documents of another school, by their id', () => {
  let mine: Tenant;
  let theirs: Tenant;
  let owner: string;
  let outsider: string;
  let ids: Record<string, string>;
  let files: MemoryFiles;

  const call = (
    method: 'get' | 'post' | 'put' | 'patch' | 'delete',
    path: string,
    token: string,
    body?: object,
  ) => {
    const withCampus = `${path}${path.includes('?') ? '&' : '?'}subSchoolId=${
      token === owner ? theirs.subSchoolId : mine.subSchoolId
    }`;
    return request(app)[method](withCampus).set('Authorization', token).send(body);
  };
  const fill = (path: string) => path.replace(/\{(\w+)\}/g, (_, key: string) => ids[key] ?? key);

  beforeEach(async () => {
    files = new MemoryFiles();
    configureDocuments({ files, verifyBaseUrl: 'https://app.example.org' });
    mine = await createTenant();
    theirs = await createTenant();
    outsider = await directorOf(mine);
    owner = await directorOf(theirs);

    const template = await publishedStarter(owner);
    const folder = await request(app)
      .post('/api/documents/folders')
      .set('Authorization', owner)
      .send({ name: 'Bulletins' })
      .expect(201);
    const policy = await request(app)
      .post('/api/documents/policies')
      .set('Authorization', owner)
      .send({ documentType: 'bulletin', steps: [] })
      .expect(201);
    const stamp = await request(app)
      .post('/api/documents/assets?kind=stamp')
      .set('Authorization', owner)
      .set('Content-Type', 'image/png')
      .send(
        await sharp({ create: { width: 40, height: 40, channels: 3, background: '#cc3333' } })
          .png()
          .toBuffer(),
      )
      .expect(201);
    const data = await classWithGrades(theirs);
    const issued = await request(app)
      .post('/api/documents/issued')
      .set('Authorization', owner)
      .send(issueBody(data))
      .expect(201);

    ids = {
      template: template.id,
      folder: folder.body.data.id,
      policy: policy.body.data.id,
      issued: issued.body.data.id,
      asset: stamp.body.data.id,
      student: data.students[0]!.id,
    };
  });

  afterAll(() => configureDocuments({}));

  const reads = [
    '/api/documents/templates/{template}',
    '/api/documents/templates/{template}/versions',
    '/api/documents/assets/{asset}/content',
    '/api/documents/policies/{policy}',
    '/api/documents/policies/{policy}/versions',
    '/api/documents/issued/{issued}',
    '/api/documents/issued/{issued}/pdf',
    '/api/documents/prefill/{student}',
  ];

  it('serves them to their school and not to another', async () => {
    const problems: string[] = [];
    for (const template of reads) {
      const path = fill(template);
      const own = await call('get', path, owner);
      if (own.status >= 300) {
        problems.push(`GET ${template}: the owner got ${own.status}`);
        continue;
      }
      const foreign = await call('get', path, outsider);
      if (![403, 404].includes(foreign.status)) {
        problems.push(`GET ${template}: another school got ${foreign.status}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('lists nothing of theirs for another school', async () => {
    const lists = [
      '/api/documents/issued',
      `/api/documents/issued?subjectId=${'{student}'}`,
      '/api/documents/outbox',
    ];
    const asOwner = await call('get', fill(lists[0]!), owner);
    expect(asOwner.body.data, 'the owner sees what was issued').toHaveLength(1);

    for (const path of lists) {
      const res = await call('get', fill(path), outsider);
      const rows = (res.body?.data ?? []) as unknown[];
      expect(
        [403, 404].includes(res.status) || (res.status === 200 && rows.length === 0),
        `${path}: ${res.status} ${JSON.stringify(res.body).slice(0, 100)}`,
      ).toBe(true);
    }
  });

  const changes: [method: 'post' | 'put' | 'patch' | 'delete', path: string, body?: object][] = [
    ['patch', '/api/documents/templates/{template}', { name: 'Volé' }],
    ['put', '/api/documents/templates/{template}/draft', { layout: { blocks: [] } }],
    ['post', '/api/documents/templates/{template}/publish', { note: 'x' }],
    ['post', '/api/documents/templates/{template}/activate', { version: 1 }],
    ['post', '/api/documents/templates/{template}/archive'],
    ['post', '/api/documents/templates/{template}/delegation', { delegable: true }],
    ['post', '/api/documents/templates/{template}/duplicate', { name: 'Volé' }],
    ['post', '/api/documents/templates/{template}/preview', {}],
    ['post', '/api/documents/templates/{template}/move', { folderId: null, index: 0 }],
    ['delete', '/api/documents/templates/{template}'],
    ['patch', '/api/documents/folders/{folder}', { name: 'Volé' }],
    ['post', '/api/documents/folders/{folder}/move', { parentId: null, index: 0 }],
    ['delete', '/api/documents/folders/{folder}'],
    ['delete', '/api/documents/assets/{asset}'],
    ['put', '/api/documents/policies/{policy}/draft', { steps: [] }],
    ['post', '/api/documents/policies/{policy}/publish', { note: 'x' }],
    ['post', '/api/documents/policies/{policy}/activate', { version: 1 }],
    ['post', '/api/documents/policies/{policy}/archive'],
    ['post', '/api/documents/issued/{issued}/revoke', { reason: 'Intrus' }],
  ];

  it('refuses another school every change of them', async () => {
    const problems: string[] = [];
    for (const [method, template, body] of changes) {
      const res = await call(method, fill(template), outsider, body ?? {});
      if (![403, 404].includes(res.status)) {
        problems.push(
          `${method.toUpperCase()} ${template}: ${res.status} ${JSON.stringify(res.body).slice(0, 90)}`,
        );
      }
    }
    expect(problems).toEqual([]);

    // Nothing of theirs moved: the template, the folder and the document are as they were.
    const template = await call('get', fill('/api/documents/templates/{template}'), owner);
    expect(template.body.data.name).toBe('Bulletin officiel');
    expect(
      (await call('get', fill('/api/documents/issued/{issued}'), owner)).body.data.status,
    ).toBe('issued');
    // The image is still there for its school.
    await call('get', fill('/api/documents/assets/{asset}/content'), owner).expect(200);
  });

  it('keeps a teacher of the owning school out of the changes too', async () => {
    const teacher = bearer({
      id: (await createUser('teacher')).id,
      role: 'teacher',
      schoolId: theirs.schoolId,
      subSchoolId: theirs.subSchoolId,
    });
    for (const [method, template, body] of changes.slice(0, 6)) {
      const res = await call(method, fill(template), teacher, body ?? {});
      expect([403, 404], `${method} ${template}: ${res.status}`).toContain(res.status);
    }
  });
});
