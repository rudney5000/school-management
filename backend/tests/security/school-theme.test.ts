import request from 'supertest';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import { subSchools } from '@/db/schema';
import { bearer } from '../setup/auth';
import { createSubSchool, createTenant, type Tenant } from '../setup/factories';

const app = createApp();

describe("a campus's colour", () => {
  let tenant: Tenant;

  const as = (role: string, scope: Tenant = tenant) =>
    bearer({
      id: crypto.randomUUID(),
      role: role as never,
      schoolId: scope.schoolId,
      subSchoolId: scope.subSchoolId,
    });
  const put = (auth: string, color: unknown, id = tenant.subSchoolId) =>
    request(app).put(`/api/sub-schools/${id}/theme`).set('Authorization', auth).send({ color });
  const colourOf = async (id = tenant.subSchoolId) =>
    (await db.select().from(subSchools).where(eq(subSchools.id, id)))[0].themeColor;

  beforeEach(async () => {
    tenant = await createTenant();
  });

  it.each(['director', 'admin'])(
    'lets the %s of the campus set it, and read it back',
    async (role) => {
      const res = await put(as(role), '#0B6E4F').expect(200);
      expect(res.body.data.themeColor).toBe('#0b6e4f');

      // Every account of the campus reads it with the campus.
      const read = await request(app)
        .get(`/api/sub-schools/${tenant.subSchoolId}?schoolId=${tenant.schoolId}`)
        .set('Authorization', as('parent'))
        .expect(200);
      expect(read.body.data.themeColor).toBe('#0b6e4f');
    },
  );

  it('goes back to the default with null', async () => {
    await put(as('director'), '#0b6e4f').expect(200);
    await put(as('director'), null).expect(200);
    expect(await colourOf()).toBeNull();
  });

  it.each(['secretary', 'teacher', 'student', 'parent', 'worker'])(
    'refuses the %s',
    async (role) => {
      await put(as(role), '#0b6e4f').expect(403);
      expect(await colourOf()).toBeNull();
    },
  );

  it('needs an account', async () => {
    await request(app)
      .put(`/api/sub-schools/${tenant.subSchoolId}/theme`)
      .send({ color: '#0b6e4f' })
      .expect(401);
  });

  it.each([
    'red',
    '#fff',
    '#12345g',
    '0b6e4f',
    '#0b6e4f; background:url(x)',
    'javascript:alert(1)',
    '#0b6e4f00',
    '',
  ])('refuses %j as a colour', async (color) => {
    await put(as('director'), color).expect(400);
    expect(await colourOf()).toBeNull();
  });

  it('refuses a body with anything else in it', async () => {
    await request(app)
      .put(`/api/sub-schools/${tenant.subSchoolId}/theme`)
      .set('Authorization', as('director'))
      .send({ color: '#0b6e4f', name: 'Hacked' })
      .expect(400);
  });

  it('refuses the director of another school and of another campus', async () => {
    const other = await createTenant();
    await put(as('director', other), '#0b6e4f').expect(403);

    // A campus of the same school is not the director's own campus either.
    const sibling = await createSubSchool(tenant.schoolId);
    await put(as('director'), '#0b6e4f', sibling).expect(403);
    expect(await colourOf()).toBeNull();
    expect(await colourOf(sibling)).toBeNull();
  });

  it('is kept as a hex colour by the database itself', async () => {
    await expect(
      db
        .update(subSchools)
        .set({ themeColor: '#FFFFFF' })
        .where(eq(subSchools.id, tenant.subSchoolId)),
    ).rejects.toThrow();
    await expect(
      db.update(subSchools).set({ themeColor: 'red' }).where(eq(subSchools.id, tenant.subSchoolId)),
    ).rejects.toThrow();
  });

  it('is not changed by the general update of a campus', async () => {
    await request(app)
      .patch(`/api/sub-schools/${tenant.subSchoolId}?schoolId=${tenant.schoolId}`)
      .set('Authorization', as('admin'))
      .send({ themeColor: '#0b6e4f' })
      .expect(200);
    expect(await colourOf()).toBeNull();
  });
});
