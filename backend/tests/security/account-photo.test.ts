import request from 'supertest';
import sharp from 'sharp';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { bearer } from '../setup/auth';
import {
  createParent,
  createStudent,
  createTeacherIn,
  createTenant,
  createUser,
  type Tenant,
} from '../setup/factories';

const app = createApp();

type Role = 'admin' | 'director' | 'secretary' | 'teacher' | 'parent' | 'student';

const tokenOf = (
  tenant: Tenant,
  user: { id: string },
  role: Role,
  subSchoolId: string | undefined = tenant.subSchoolId,
) => bearer({ id: user.id, role, schoolId: tenant.schoolId, subSchoolId });

const picture = (format: 'jpeg' | 'png' | 'webp' = 'jpeg', size = { width: 600, height: 800 }) =>
  sharp({ create: { ...size, channels: 3, background: '#36c' } })
    .toFormat(format)
    .toBuffer();

const send = (token: string, url: string, body: Buffer, type = 'image/jpeg') =>
  request(app).put(url).set('Authorization', token).set('Content-Type', type).send(body);
const read = (token: string, url: string) => request(app).get(url).set('Authorization', token);

describe('the photo of an account', () => {
  let tenant: Tenant;
  let director: string;
  let secretary: string;

  const teacherUrl = (id: string, extra = '') =>
    `/api/teachers/${id}/photo?subSchoolId=${tenant.subSchoolId}${extra}`;
  const parentUrl = (id: string) => `/api/parents/${id}/photo?subSchoolId=${tenant.subSchoolId}`;

  beforeEach(async () => {
    tenant = await createTenant();
    director = tokenOf(tenant, await createUser('director'), 'director');
    secretary = tokenOf(tenant, await createUser('secretary'), 'secretary');
  });

  describe('the one of the person who is signed in', () => {
    it('is set, read as a small portrait and removed by a teacher', async () => {
      const { user } = await createTeacherIn(tenant.subSchoolId);
      const me = tokenOf(tenant, user, 'teacher');

      expect((await read(me, '/api/auth/me/photo').expect(200)).body.data.photo).toBeNull();
      await send(me, '/api/auth/me/photo', await picture('png'), 'image/png').expect(200);

      const photo = (await read(me, '/api/auth/me/photo').expect(200)).body.data.photo as string;
      expect(photo).toMatch(/^data:image\/jpeg;base64,/);
      const bytes = Buffer.from(photo.split(',')[1], 'base64');
      expect(await sharp(bytes).metadata()).toMatchObject({ width: 300, height: 390 });

      await request(app).delete('/api/auth/me/photo').set('Authorization', me).expect(204);
      expect((await read(me, '/api/auth/me/photo').expect(200)).body.data.photo).toBeNull();
    });

    it('belongs to each account: nobody sees or replaces another one through it', async () => {
      const a = await createTeacherIn(tenant.subSchoolId);
      const b = await createTeacherIn(tenant.subSchoolId);
      await send(tokenOf(tenant, a.user, 'teacher'), '/api/auth/me/photo', await picture()).expect(
        200,
      );

      const other = await read(tokenOf(tenant, b.user, 'teacher'), '/api/auth/me/photo').expect(
        200,
      );

      expect(other.body.data.photo).toBeNull();
    });

    it('is set by a parent, and by the administration', async () => {
      const parent = await createParent(tenant.subSchoolId);
      const account = await createUser('parent', { parentId: parent.id });
      await send(tokenOf(tenant, account, 'parent'), '/api/auth/me/photo', await picture()).expect(
        200,
      );
      await send(director, '/api/auth/me/photo', await picture()).expect(200);

      expect((await read(director, '/api/auth/me/photo')).body.data.photo).toMatch(/^data:image/);
    });

    it("is the photo of the record for a student, the one that the school's cards print", async () => {
      const student = await createStudent(tenant.subSchoolId);
      const account = await createUser('student', { studentId: student.id });
      const me = tokenOf(tenant, account, 'student');

      await send(me, '/api/auth/me/photo', await picture()).expect(200);

      const onRecord = await read(
        secretary,
        `/api/students/${student.id}/photo?subSchoolId=${tenant.subSchoolId}`,
      ).expect(200);
      expect(onRecord.body.data.photo).toMatch(/^data:image\/jpeg/);
      expect((await read(me, '/api/auth/me/photo')).body.data.photo).toBe(onRecord.body.data.photo);

      await request(app).delete('/api/auth/me/photo').set('Authorization', me).expect(204);
      await read(
        secretary,
        `/api/students/${student.id}/photo?subSchoolId=${tenant.subSchoolId}`,
      ).expect(404);
    });

    it('refuses what is not a picture, an SVG, an empty file, and someone who is not signed in', async () => {
      const { user } = await createTeacherIn(tenant.subSchoolId);
      const me = tokenOf(tenant, user, 'teacher');

      await send(me, '/api/auth/me/photo', Buffer.from('not a picture')).expect(400);
      await send(
        me,
        '/api/auth/me/photo',
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>x</script></svg>'),
        'image/svg+xml',
      ).expect(400);
      await send(me, '/api/auth/me/photo', Buffer.alloc(0)).expect(400);
      await request(app)
        .put('/api/auth/me/photo')
        .send(await picture())
        .expect(401);
      await request(app).get('/api/auth/me/photo').expect(401);
    });

    it('refuses a picture over 6 MB', async () => {
      const { user } = await createTeacherIn(tenant.subSchoolId);

      await send(
        tokenOf(tenant, user, 'teacher'),
        '/api/auth/me/photo',
        Buffer.alloc(6 * 1024 * 1024 + 10, 1),
        'image/png',
      ).expect(413);
    });
  });

  describe('the one of a teacher, seen from the school', () => {
    it('shows in the list as soon as one is kept, and not before', async () => {
      const { teacher, user } = await createTeacherIn(tenant.subSchoolId);
      const list = async () =>
        (
          await request(app)
            .get(`/api/teachers?subSchoolId=${tenant.subSchoolId}`)
            .set('Authorization', secretary)
            .expect(200)
        ).body.data as Array<{ id: string; hasPhoto: boolean }>;

      expect((await list()).find((t) => t.id === teacher.id)?.hasPhoto).toBe(false);
      await send(tokenOf(tenant, user, 'teacher'), '/api/auth/me/photo', await picture());

      expect((await list()).find((t) => t.id === teacher.id)?.hasPhoto).toBe(true);
      expect(JSON.stringify(await list())).not.toContain('base64');
    });

    it('is read by the school, and changed for the teacher by the administration only', async () => {
      const { teacher, user } = await createTeacherIn(tenant.subSchoolId);

      await send(secretary, teacherUrl(teacher.id), await picture()).expect(200);

      const seen = await read(director, teacherUrl(teacher.id)).expect(200);
      expect(seen.body.data.photo).toMatch(/^data:image\/jpeg/);
      // The teacher sees the same photo from their own account.
      expect(
        (await read(tokenOf(tenant, user, 'teacher'), '/api/auth/me/photo')).body.data.photo,
      ).toBe(seen.body.data.photo);
      await send(tokenOf(tenant, user, 'teacher'), teacherUrl(teacher.id), await picture()).expect(
        403,
      );
      await request(app)
        .delete(teacherUrl(teacher.id))
        .set('Authorization', tokenOf(tenant, user, 'teacher'))
        .expect(403);

      await request(app).delete(teacherUrl(teacher.id)).set('Authorization', director).expect(204);
      await read(director, teacherUrl(teacher.id)).expect(404);
    });

    it('never reaches a teacher of another school', async () => {
      const other = await createTenant();
      const { teacher, user } = await createTeacherIn(other.subSchoolId);
      await send(
        tokenOf(other, user, 'teacher', other.subSchoolId),
        '/api/auth/me/photo',
        await picture(),
      );

      await read(director, teacherUrl(teacher.id)).expect(404);
      await send(director, teacherUrl(teacher.id), await picture()).expect(404);
    });

    it('is not an invitation to make up an account: a teacher with none has no photo to set', async () => {
      const { teacher, user } = await createTeacherIn(tenant.subSchoolId);
      const { db } = await import('@/db');
      const { users } = await import('@/db/schema');
      const { eq } = await import('drizzle-orm');
      await db.delete(users).where(eq(users.id, user.id));

      await send(secretary, teacherUrl(teacher.id), await picture()).expect(404);
    });
  });

  describe('the one of a parent, seen from the school', () => {
    it('is read by the school, by the parent themselves, and by no other parent', async () => {
      const parent = await createParent(tenant.subSchoolId);
      const account = await createUser('parent', { parentId: parent.id });
      const mine = tokenOf(tenant, account, 'parent');
      const otherParent = await createParent(tenant.subSchoolId);
      const strangers = tokenOf(
        tenant,
        await createUser('parent', { parentId: otherParent.id }),
        'parent',
      );
      await send(mine, '/api/auth/me/photo', await picture());

      await read(secretary, parentUrl(parent.id)).expect(200);
      await read(mine, parentUrl(parent.id)).expect(200);
      await read(strangers, parentUrl(parent.id)).expect(403);
    });

    it('shows in the list of parents, and is changed for them by the administration only', async () => {
      const parent = await createParent(tenant.subSchoolId);
      await createUser('parent', { parentId: parent.id });
      const list = async () =>
        (
          await request(app)
            .get(`/api/parents?subSchoolId=${tenant.subSchoolId}`)
            .set('Authorization', director)
            .expect(200)
        ).body.data as Array<{ id: string; hasPhoto: boolean }>;

      expect((await list()).find((p) => p.id === parent.id)?.hasPhoto).toBe(false);
      await send(secretary, parentUrl(parent.id), await picture()).expect(200);
      expect((await list()).find((p) => p.id === parent.id)?.hasPhoto).toBe(true);

      const teacher = tokenOf(tenant, (await createTeacherIn(tenant.subSchoolId)).user, 'teacher');
      await send(teacher, parentUrl(parent.id), await picture()).expect(403);
    });
  });
});
