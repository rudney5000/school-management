import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { bearer } from '../setup/auth';
import { createTenant, createUser, type Tenant } from '../setup/factories';

const app = createApp();

/** The subjects of a school are written by its direction and its secretariat, not by a teacher. */
describe('who writes the subjects of a school', () => {
  let tenant: Tenant;

  const as = async (role: 'director' | 'secretary' | 'teacher' | 'parent') =>
    bearer({
      id: (await createUser(role)).id,
      role,
      schoolId: tenant.schoolId,
      subSchoolId: tenant.subSchoolId,
    });
  const create = (token: string) =>
    request(app)
      .post('/api/courses')
      .set('Authorization', token)
      .send({ name: 'Histoire', code: 'HIST', subSchoolId: tenant.subSchoolId });

  beforeEach(async () => {
    tenant = await createTenant();
  });

  it('lets the director and the secretary create, change and remove one', async () => {
    for (const role of ['director', 'secretary'] as const) {
      const token = await as(role);
      const made = await create(token);
      expect(made.status, role).toBe(201);
      const id = made.body.data.id as string;
      const query = `?subSchoolId=${tenant.subSchoolId}`;
      expect(
        (
          await request(app)
            .patch(`/api/courses/${id}${query}`)
            .set('Authorization', token)
            .send({ name: 'Histoire-géo' })
        ).status,
        role,
      ).toBe(200);
      expect(
        (await request(app).delete(`/api/courses/${id}${query}`).set('Authorization', token))
          .status,
        role,
      ).toBe(204);
    }
  });

  it('refuses a teacher and a parent, who only read them', async () => {
    for (const role of ['teacher', 'parent'] as const) {
      expect((await create(await as(role))).status, role).toBe(403);
    }
    const teacher = await as('teacher');
    const read = await request(app)
      .get(`/api/courses?subSchoolId=${tenant.subSchoolId}`)
      .set('Authorization', teacher);
    expect(read.status).toBe(200);
  });
});
