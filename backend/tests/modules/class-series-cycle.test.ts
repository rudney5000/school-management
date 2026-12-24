import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { bearer } from '../setup/auth';
import { createTenant, createUser, type Tenant } from '../setup/factories';

const app = createApp();

type Role = 'admin' | 'director' | 'secretary' | 'teacher' | 'parent' | 'student';

async function tokenFor(tenant: Tenant, role: Role) {
  const user = await createUser(role);
  return bearer({
    id: user.id,
    role,
    schoolId: tenant.schoolId,
    subSchoolId: tenant.subSchoolId,
  });
}

describe('the series and the cycle of a class', () => {
  let tenant: Tenant;
  let director: string;

  const create = (body: object, token = director) =>
    request(app)
      .post('/api/classes')
      .set('Authorization', token)
      .send({
        name: 'Terminale C',
        gradeLevel: 'Terminale',
        subSchoolId: tenant.subSchoolId,
        ...body,
      });
  const update = (id: string, body: object, token = director) =>
    request(app)
      .patch(`/api/classes/${id}?subSchoolId=${tenant.subSchoolId}`)
      .set('Authorization', token)
      .send(body);
  const list = async (token = director) =>
    (
      await request(app)
        .get(`/api/classes?subSchoolId=${tenant.subSchoolId}`)
        .set('Authorization', token)
        .expect(200)
    ).body.data as Array<{ id: string; series: string | null; cycle: string | null }>;

  beforeEach(async () => {
    tenant = await createTenant();
    director = await tokenFor(tenant, 'director');
  });

  it('are written with the class and read back with it', async () => {
    const res = await create({ series: 'C', cycle: 'upper_secondary' }).expect(201);

    expect(res.body.data).toMatchObject({ series: 'C', cycle: 'upper_secondary' });
    expect((await list())[0]).toMatchObject({ series: 'C', cycle: 'upper_secondary' });
  });

  it('are empty for a class that has neither, as every class was before', async () => {
    const res = await create({}).expect(201);

    expect(res.body.data).toMatchObject({ series: null, cycle: null });
  });

  it('keeps a series as it was written, trimmed, and reads an empty one as none', async () => {
    const written = await create({ series: '  TI ' }).expect(201);
    const empty = await create({ name: 'Autre', series: '   ' }).expect(201);

    expect(written.body.data.series).toBe('TI');
    expect(empty.body.data.series).toBeNull();
  });

  it('can be set, changed and taken away later', async () => {
    const id = (await create({}).expect(201)).body.data.id as string;

    await update(id, { series: 'D', cycle: 'upper_secondary' }).expect(200);
    expect((await list())[0]).toMatchObject({ series: 'D', cycle: 'upper_secondary' });

    await update(id, { series: 'G', cycle: 'lower_secondary' }).expect(200);
    expect((await list())[0]).toMatchObject({ series: 'G', cycle: 'lower_secondary' });

    await update(id, { series: null, cycle: null }).expect(200);
    expect((await list())[0]).toMatchObject({ series: null, cycle: null });
  });

  it('are left as they are when an update does not name them', async () => {
    const id = (await create({ series: 'C', cycle: 'upper_secondary' }).expect(201)).body.data
      .id as string;

    await update(id, { capacity: 40 }).expect(200);

    expect((await list())[0]).toMatchObject({ series: 'C', cycle: 'upper_secondary' });
  });

  it('refuses a cycle that does not exist, and a series that is too long', async () => {
    await create({ cycle: 'university' }).expect(400);
    await create({ series: 'x'.repeat(21) }).expect(400);
    const id = (await create({}).expect(201)).body.data.id as string;
    await update(id, { cycle: 'collège' }).expect(400);
    await update(id, { series: 'x'.repeat(21) }).expect(400);
  });

  it('knows the four cycles', async () => {
    for (const cycle of ['preschool', 'primary', 'lower_secondary', 'upper_secondary']) {
      await create({ name: cycle, cycle }).expect(201);
    }

    expect((await list()).map((c) => c.cycle).sort()).toEqual([
      'lower_secondary',
      'preschool',
      'primary',
      'upper_secondary',
    ]);
  });

  it('is for the admin and the director', async () => {
    for (const role of ['secretary', 'teacher', 'parent', 'student'] as const) {
      await create({ series: 'C' }, await tokenFor(tenant, role)).expect(403);
    }
    await create({ series: 'C' }, await tokenFor(tenant, 'admin')).expect(201);
  });
});
