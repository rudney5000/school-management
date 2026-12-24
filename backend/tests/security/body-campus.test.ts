import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { bearer } from '../setup/auth';
import { createSubSchool, createTenant, createUser, type Tenant } from '../setup/factories';

const app = createApp();

type Role = 'admin' | 'director' | 'secretary';

/**
 * A write that names its campus in the body must name the one the account works in: the body
 * is the client's word, and a campus it names is not thereby its own.
 */
describe('creating something in a campus named in the body', () => {
  let tenant: Tenant;
  let stranger: Tenant;
  let sibling: string;

  const session = async (role: Role) =>
    bearer({
      id: (await createUser(role)).id,
      role,
      schoolId: tenant.schoolId,
      subSchoolId: tenant.subSchoolId,
    });

  const creations = (
    subSchoolId: string,
    userId: string,
  ): Record<string, { path: string; body: object }> => ({
    class: { path: '/api/classes', body: { name: 'Classe', subSchoolId } },
    course: { path: '/api/courses', body: { name: 'Cours', code: 'C-1', subSchoolId } },
    parent: {
      path: '/api/parents',
      body: {
        userId,
        firstName: 'Anne',
        lastName: 'Nzuzi',
        email: `anne-${Math.random().toString(36).slice(2)}@test.local`,
        gender: 'female',
        subSchoolId,
      },
    },
    teacher: {
      path: '/api/teachers',
      body: {
        firstName: 'Paul',
        lastName: 'Mbuyi',
        email: `paul-${Math.random().toString(36).slice(2)}@test.local`,
        gender: 'male',
        dateOfBirth: '1985-01-01',
        enrollmentDate: '2020-09-01',
        hireDate: '2020-09-01',
        subSchoolId,
      },
    },
  });

  beforeEach(async () => {
    tenant = await createTenant();
    stranger = await createTenant();
    sibling = await createSubSchool(tenant.schoolId);
  });

  for (const kind of ['class', 'course', 'parent', 'teacher']) {
    describe(`a ${kind}`, () => {
      const post = async (role: Role, subSchoolId: string) => {
        const { path, body } = creations(subSchoolId, (await createUser('parent')).id)[kind]!;
        return request(app)
          .post(path)
          .set('Authorization', await session(role))
          .send(body);
      };

      it('is created in the campus of the account', async () => {
        const res = await post('director', tenant.subSchoolId);
        expect(res.status).toBe(201);
      });

      it('is refused in the campus of another school', async () => {
        expect((await post('director', stranger.subSchoolId)).status).toBe(403);
        expect((await post('admin', stranger.subSchoolId)).status).toBe(403);
      });

      it('is refused in another campus of the same school, unless the account works there', async () => {
        expect((await post('director', sibling)).status).toBe(403);
        // The administrator who has not moved there is in the campus of the account too.
        expect((await post('admin', sibling)).status).toBe(403);
      });
    });
  }
});
