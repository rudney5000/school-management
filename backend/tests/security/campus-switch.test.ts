import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { bearer } from '../setup/auth';
import {
  createClass,
  createSubSchool,
  createTenant,
  createUser,
  type Tenant,
} from '../setup/factories';

const app = createApp();

const HEADER = 'X-Sub-School-Id';

type Role = 'admin' | 'director' | 'secretary' | 'teacher' | 'super_admin';

describe('an administrator of a group works in the campus they choose', () => {
  let tenant: Tenant;
  let second: string;
  let ownClass: { id: string };
  let otherClass: { id: string };

  const session = async (role: Role, t: Tenant = tenant) =>
    bearer({
      id: (await createUser(role)).id,
      role,
      schoolId: t.schoolId,
      subSchoolId: t.subSchoolId,
    });
  const classes = (token: string, campus?: string) => {
    // The list asks for a campus in its query, which the token or the header then overrides.
    const call = request(app)
      .get(`/api/classes?subSchoolId=${tenant.subSchoolId}`)
      .set('Authorization', token);
    return campus ? call.set(HEADER, campus) : call;
  };
  const idsOf = async (token: string, campus?: string) =>
    ((await classes(token, campus).expect(200)).body.data as { id: string }[]).map((c) => c.id);

  beforeEach(async () => {
    tenant = await createTenant();
    second = await createSubSchool(tenant.schoolId);
    ownClass = await createClass(tenant.subSchoolId);
    otherClass = await createClass(second);
  });

  it('stays in the campus of the account when no campus is named', async () => {
    expect(await idsOf(await session('admin'))).toEqual([ownClass.id]);
  });

  it('reads the other campus of the group when it is named', async () => {
    expect(await idsOf(await session('admin'), second)).toEqual([otherClass.id]);
  });

  it('stays where it is when its own campus is named', async () => {
    expect(await idsOf(await session('admin'), tenant.subSchoolId)).toEqual([ownClass.id]);
  });

  it('writes in the campus it is working in, and nowhere else', async () => {
    const admin = await session('admin');
    const create = (campus: string, body: string) =>
      request(app)
        .post('/api/classes')
        .set('Authorization', admin)
        .set(HEADER, campus)
        .send({ name: 'Nouvelle classe', gradeLevel: '6ème', subSchoolId: body });

    await create(second, second).expect(201);
    // The body names another campus than the one it is working in: refused, as for any account.
    await create(second, tenant.subSchoolId).expect(403);

    expect(await idsOf(admin, second)).toHaveLength(2);
    expect(await idsOf(admin)).toEqual([ownClass.id]);
  });

  describe('what it refuses', () => {
    it('a campus of another school', async () => {
      const stranger = await createTenant();
      await classes(await session('admin'), stranger.subSchoolId).expect(403);
    });

    it('something that is not a campus', async () => {
      const admin = await session('admin');
      await classes(admin, 'not-a-uuid').expect(403);
      await classes(admin, '00000000-0000-4000-8000-000000000000').expect(403);
    });

    it('a campus when the account has no school', async () => {
      const token = bearer({
        id: (await createUser('admin')).id,
        role: 'admin',
        schoolId: '',
        subSchoolId: tenant.subSchoolId,
      });
      await classes(token, second).expect(403);
    });
  });

  describe('who may do it', () => {
    it('is the administrator only: the others keep the campus of their account', async () => {
      for (const role of ['director', 'secretary', 'teacher'] as const) {
        expect(await idsOf(await session(role), second)).toEqual([ownClass.id]);
      }
    });

    it('does not change what the platform account can do', async () => {
      const platform = bearer({
        id: (await createUser('super_admin')).id,
        role: 'super_admin',
        schoolId: '',
      });
      const res = await request(app)
        .get(`/api/classes?subSchoolId=${second}`)
        .set('Authorization', platform)
        .expect(200);
      expect((res.body.data as { id: string }[]).map((c) => c.id)).toEqual([otherClass.id]);
    });
  });
});
