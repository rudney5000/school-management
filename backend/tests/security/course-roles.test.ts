import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { bearer } from '../setup/auth';
import {
  createClass,
  createCourse,
  createTenant,
  createUser,
  type Tenant,
} from '../setup/factories';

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

  it('lets the secretary place a subject in a class, copy a class and take one out, not a teacher', async () => {
    const [klass, other] = [
      await createClass(tenant.subSchoolId),
      await createClass(tenant.subSchoolId),
    ];
    const course = await createCourse(tenant.subSchoolId);
    const query = `?subSchoolId=${tenant.subSchoolId}`;
    const place = (token: string) =>
      request(app)
        .put(`/api/classes/${klass.id}/courses/${course.id}${query}`)
        .set('Authorization', token)
        .send({ coefficient: 3 });

    for (const role of ['teacher', 'parent'] as const) {
      expect((await place(await as(role))).status, role).toBe(403);
    }
    const secretary = await as('secretary');
    expect((await place(secretary)).status).toBe(200);
    const read = await request(app)
      .get(`/api/classes/${klass.id}/courses${query}`)
      .set('Authorization', secretary)
      .expect(200);
    expect(read.body.data.courses).toContainEqual(
      expect.objectContaining({ courseId: course.id, linked: true, coefficient: 3 }),
    );

    await request(app)
      .post(`/api/classes/${other.id}/courses/copy${query}`)
      .set('Authorization', secretary)
      .send({ fromClassId: klass.id })
      .expect(200);
    await request(app)
      .delete(`/api/classes/${klass.id}/courses/${course.id}${query}`)
      .set('Authorization', secretary)
      .expect(204);

    // The classes themselves stay with the direction.
    await request(app)
      .patch(`/api/classes/${klass.id}${query}`)
      .set('Authorization', secretary)
      .send({ name: 'Volée' })
      .expect(403);
    await request(app)
      .delete(`/api/classes/${klass.id}${query}`)
      .set('Authorization', secretary)
      .expect(403);
  });
});
