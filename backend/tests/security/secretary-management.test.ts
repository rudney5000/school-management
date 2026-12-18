import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { bearer } from '../setup/auth';
import {
  createStudent,
  createTenant,
  createUser,
  createWorker,
  type Tenant,
} from '../setup/factories';

const app = createApp();

describe('the secretary manages people, attendance and events', () => {
  let tenant: Tenant;
  let secretary: string;

  beforeEach(async () => {
    tenant = await createTenant();
    const worker = await createWorker(tenant.subSchoolId);
    const user = await createUser('secretary', { workerId: worker.id });
    secretary = bearer({ id: user.id, role: 'secretary', ...tenant });
  });

  const send = (method: 'get' | 'post' | 'patch' | 'delete', url: string, body?: object) =>
    request(app)[method](url).set('Authorization', secretary).send(body);

  it.each([
    'parents',
    'teachers',
    'workers',
    'events',
    'attendances/students',
    'attendances/teachers',
    'courses',
    'schedules',
  ])('reads %s', async (resource) => {
    const res = await send('get', `/api/${resource}?subSchoolId=${tenant.subSchoolId}`);
    expect(res.status).toBe(200);
  });

  // The body is empty on purpose: 400 shows the request passed the role check.
  it.each([
    'parents',
    'teachers',
    'students',
    'workers',
    'events',
    'attendances/students',
    'attendances/teachers',
  ])('may create %s', async (resource) => {
    const res = await send('post', `/api/${resource}`, {});
    expect(res.status).toBe(400);
  });

  describe('accounts', () => {
    const register = async (role: string, links: object) =>
      send('post', '/api/auth/register', {
        username: `new.${role}`,
        password: 'password123',
        role,
        ...links,
      });

    it('creates the accounts of staff without leadership rights and of students', async () => {
      const worker = await createWorker(tenant.subSchoolId);
      const student = await createStudent(tenant.subSchoolId);

      expect((await register('worker', { workerId: worker.id })).status).toBe(201);
      expect((await register('student', { studentId: student.id })).status).toBe(201);
    });

    it.each(['director', 'admin', 'secretary'])(
      'cannot create a %s account, which would raise her own rights',
      async (role) => {
        const worker = await createWorker(tenant.subSchoolId);
        expect((await register(role, { workerId: worker.id })).status).toBe(403);
      },
    );
  });

  describe('employees', () => {
    const employee = () => ({
      firstName: 'Awa',
      lastName: 'Kanza',
      email: `awa-${Date.now()}@test.local`,
    });

    it('adds and edits an ordinary employee of her school', async () => {
      const created = await send('post', '/api/workers', {
        ...employee(),
        subSchoolId: tenant.subSchoolId,
      });
      expect(created.status).toBe(201);

      const url = `/api/workers/${created.body.data.id}?subSchoolId=${tenant.subSchoolId}`;
      expect((await send('patch', url, { jobTitle: 'Gardien' })).status).toBe(200);
      expect((await send('delete', url)).status).toBe(204);
    });

    it('cannot add an employee to another school', async () => {
      const other = await createTenant();

      const res = await send('post', '/api/workers', {
        ...employee(),
        subSchoolId: other.subSchoolId,
      });
      expect(res.status).toBe(403);
    });

    it.each(['director', 'admin'] as const)(
      'cannot change or remove the record of a %s',
      async (role) => {
        const leader = await createWorker(tenant.subSchoolId);
        await createUser(role, { workerId: leader.id });
        const url = `/api/workers/${leader.id}?subSchoolId=${tenant.subSchoolId}`;

        expect((await send('patch', url, { jobTitle: 'Autre' })).status).toBe(403);
        expect((await send('delete', url)).status).toBe(403);
      },
    );
  });
});
