import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { OFFERED_STARTERS, STARTERS } from '@school-hub/documents';
import { createApp } from '@/app';
import { configureDocuments } from '@/modules/documents/documents.module';
import { bearer } from '../setup/auth';
import { MemoryFiles, directorOf, publishedStarter } from '../setup/documents';
import { createTenant, createUser, type Tenant } from '../setup/factories';

const app = createApp();

beforeEach(() => {
  configureDocuments({ files: new MemoryFiles(), verifyBaseUrl: 'https://app.example.org' });
});
afterAll(() => configureDocuments({}));

describe('the starters a school can pick', () => {
  let tenant: Tenant;
  let director: string;

  beforeEach(async () => {
    tenant = await createTenant();
    director = await directorOf(tenant);
  });

  it('lists the ones installed in every school and the ones offered', async () => {
    const res = await request(app)
      .get('/api/documents/starters')
      .set('Authorization', director)
      .expect(200);
    const keys = res.body.data.map((s: { key: string }) => s.key);
    for (const starter of [...STARTERS, ...OFFERED_STARTERS]) expect(keys).toContain(starter.key);
    expect(OFFERED_STARTERS.map((s) => s.key)).toEqual(
      expect.arrayContaining(['bulletin-detaille-cg', 'bulletin-detaille-cd']),
    );
  });

  it('gives the layout of one, for the editor to apply', async () => {
    const res = await request(app)
      .get('/api/documents/starters/bulletin-detaille-cg')
      .set('Authorization', director)
      .expect(200);
    expect(res.body.data).toMatchObject({
      key: 'bulletin-detaille-cg',
      documentType: 'bulletin',
      name: expect.stringContaining('Congo'),
    });
    expect(res.body.data.layout.blocks.map((b: { type: string }) => b.type)).toEqual(
      expect.arrayContaining(['panels', 'gradesTable', 'signatures']),
    );
    await request(app)
      .get('/api/documents/starters/nothing')
      .set('Authorization', director)
      .expect(404);
  });

  it('is for those who work with documents, and not for a teacher', async () => {
    const teacher = bearer({
      id: (await createUser('teacher')).id,
      role: 'teacher',
      schoolId: tenant.schoolId,
      subSchoolId: tenant.subSchoolId,
    });
    await request(app)
      .get('/api/documents/starters/bulletin-detaille-cg')
      .set('Authorization', teacher)
      .expect(403);
  });

  it('previews the detailed report card on a school’s bulletin without saving it', async () => {
    const template = await publishedStarter(director);
    const starter = (
      await request(app)
        .get('/api/documents/starters/bulletin-detaille-cd')
        .set('Authorization', director)
        .expect(200)
    ).body.data;

    await request(app)
      .post(`/api/documents/templates/${template.id}/preview`)
      .set('Authorization', director)
      .send({ layout: starter.layout })
      .expect(200)
      .expect('Content-Type', 'application/pdf');

    // Previewing changed nothing: the school still has its own layout.
    const draft = (
      await request(app)
        .get(`/api/documents/templates/${template.id}`)
        .set('Authorization', director)
        .expect(200)
    ).body.data;
    expect(JSON.stringify(draft.draftLayout)).not.toContain('Justice');
  });

  it('can start a free template from a starter of its own type only', async () => {
    await request(app)
      .post('/api/documents/templates')
      .set('Authorization', director)
      .send({ documentType: 'free', name: 'X', starter: 'bulletin-detaille-cg' })
      .expect(400);
  });
});
