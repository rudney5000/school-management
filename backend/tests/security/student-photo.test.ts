import { randomUUID } from 'node:crypto';
import request from 'supertest';
import sharp from 'sharp';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { createApp } from '@/app';
import { db } from '@/db';
import { attachments, enrollments, studentPhotos } from '@/db/schema';
import { storage } from '@/config/storage';
import { bearer } from '../setup/auth';
import {
  createClass,
  createEnrollment,
  createParent,
  createStudent,
  createTenant,
  createUser,
  linkParentToStudent,
  type Tenant,
} from '../setup/factories';

const app = createApp();

type Role = 'admin' | 'director' | 'secretary' | 'teacher' | 'parent' | 'student';

async function tokenFor(
  tenant: Tenant,
  role: Role,
  links: { studentId?: string; parentId?: string } = {},
) {
  const user = await createUser(role, links);
  return bearer({ id: user.id, role, schoolId: tenant.schoolId, subSchoolId: tenant.subSchoolId });
}

const picture = (
  format: 'jpeg' | 'png' | 'webp' = 'jpeg',
  size = { width: 600, height: 800 },
  background = '#c33',
) =>
  sharp({ create: { ...size, channels: 3, background } })
    .toFormat(format)
    .toBuffer();
const MIME = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' } as const;

describe('the photo of a student', () => {
  let tenant: Tenant;
  let student: { id: string };
  let secretary: string;
  let director: string;

  const send = (token: string, id: string, body: Buffer | string, type = 'image/jpeg') =>
    request(app).put(`/api/students/${id}/photo`).set('Authorization', token).type(type).send(body);
  const read = (token: string, id: string) =>
    request(app).get(`/api/students/${id}/photo`).set('Authorization', token);
  const listed = async () =>
    (
      await request(app)
        .get(`/api/students?subSchoolId=${tenant.subSchoolId}`)
        .set('Authorization', director)
        .expect(200)
    ).body.data as Array<{ id: string; hasPhoto: boolean; photoKey?: unknown }>;

  beforeEach(async () => {
    tenant = await createTenant();
    student = await createStudent(tenant.subSchoolId);
    await createEnrollment(student.id, (await createClass(tenant.subSchoolId)).id);
    secretary = await tokenFor(tenant, 'secretary');
    director = await tokenFor(tenant, 'director');
  });

  describe('sending it', () => {
    it.each(['jpeg', 'png', 'webp'] as const)(
      'keeps a %s as a small portrait JPEG, and says the student has one',
      async (format) => {
        await send(secretary, student.id, await picture(format), MIME[format]).expect(200);

        const res = await read(secretary, student.id).expect(200);
        const bytes = Buffer.from(res.body.data.photo.split(',')[1], 'base64');
        expect(res.body.data.photo).toMatch(/^data:image\/jpeg;base64,/);
        expect(await sharp(bytes).metadata()).toMatchObject({
          format: 'jpeg',
          width: 300,
          height: 390,
        });
        expect((await listed()).find((s) => s.id === student.id)?.hasPhoto).toBe(true);
      },
    );

    it('replaces the photo, and takes it away', async () => {
      await send(secretary, student.id, await picture('jpeg', undefined, '#c33')).expect(200);
      await send(
        secretary,
        student.id,
        await picture('png', undefined, '#33c'),
        'image/png',
      ).expect(200);
      expect(await db.select().from(studentPhotos)).toHaveLength(1);

      await request(app)
        .delete(`/api/students/${student.id}/photo`)
        .set('Authorization', director)
        .expect(204);

      await read(secretary, student.id).expect(404);
      expect((await listed()).find((s) => s.id === student.id)?.hasPhoto).toBe(false);
    });

    it('turns a landscape picture into a portrait, and applies its orientation', async () => {
      await send(secretary, student.id, await picture('jpeg', { width: 1600, height: 900 })).expect(
        200,
      );

      const bytes = Buffer.from(
        (await read(secretary, student.id).expect(200)).body.data.photo.split(',')[1],
        'base64',
      );
      expect(await sharp(bytes).metadata()).toMatchObject({ width: 300, height: 390 });
    });

    it("tells on the student's record whether a photo is kept, to the secretary who sets it", async () => {
      const record = async () =>
        (
          await request(app)
            .get(`/api/students/${student.id}`)
            .query({ subSchoolId: tenant.subSchoolId })
            .set('Authorization', secretary)
            .expect(200)
        ).body.data;

      expect((await record()).hasPhoto).toBe(false);
      await send(secretary, student.id, await picture()).expect(200);
      expect((await record()).hasPhoto).toBe(true);
    });

    it('never gives the storage of the photo away in the list of students', async () => {
      await send(secretary, student.id, await picture()).expect(200);

      const row = (await listed()).find((s) => s.id === student.id)!;

      expect(Object.keys(row)).not.toContain('photoKey');
      expect(JSON.stringify(row)).not.toContain('base64');
    });

    it('refuses what is not a picture, whatever it claims to be', async () => {
      await send(secretary, student.id, Buffer.from('this is not a picture')).expect(400);
      await send(
        secretary,
        student.id,
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
        'image/png',
      ).expect(400);
      // An SVG sent as such is not even read as a body.
      await send(
        secretary,
        student.id,
        '<svg xmlns="http://www.w3.org/2000/svg"/>',
        'image/svg+xml',
      ).expect(400);
      await send(secretary, student.id, Buffer.alloc(0)).expect(400);
      expect(await db.select().from(studentPhotos)).toEqual([]);
    });

    it('refuses a picture over 6 MB, and one with more than 25 million pixels', async () => {
      await send(secretary, student.id, Buffer.alloc(6 * 1024 * 1024 + 1, 1)).expect(413);
      const huge = await sharp({
        create: { width: 6000, height: 5000, channels: 3, background: '#fff' },
      })
        .png()
        .toBuffer();
      await send(secretary, student.id, huge, 'image/png').expect(400);
      expect(await db.select().from(studentPhotos)).toEqual([]);
    });
  });

  describe('who may', () => {
    it('is changed by the secretary, the admin and the director, and by nobody else', async () => {
      const jpeg = await picture();
      for (const role of ['secretary', 'admin', 'director'] as const) {
        await send(await tokenFor(tenant, role), student.id, jpeg).expect(200);
      }
      for (const role of ['teacher', 'parent', 'student'] as const) {
        const token = await tokenFor(tenant, role);
        await send(token, student.id, jpeg).expect(403);
        await request(app)
          .delete(`/api/students/${student.id}/photo`)
          .set('Authorization', token)
          .expect(403);
      }
    });

    it("shows a parent their child's photo, a student their own, and nobody else's", async () => {
      await send(secretary, student.id, await picture()).expect(200);
      const sibling = await createStudent(tenant.subSchoolId);
      await send(secretary, sibling.id, await picture()).expect(200);
      const parent = await createParent(tenant.subSchoolId);
      await linkParentToStudent(parent.id, student.id);
      const asParent = await tokenFor(tenant, 'parent', { parentId: parent.id });
      const asStudent = await tokenFor(tenant, 'student', { studentId: student.id });

      await read(asParent, student.id).expect(200);
      await read(asParent, sibling.id).expect(403);
      await read(asStudent, student.id).expect(200);
      await read(asStudent, sibling.id).expect(403);
      // A teacher reads the students of their own classes, like the record itself.
      await read(await tokenFor(tenant, 'teacher'), student.id).expect(403);
    });

    it("never reaches another school's students", async () => {
      const foreign = await createTenant();
      const stranger = await createStudent(foreign.subSchoolId);
      const foreignDirector = await tokenFor(foreign, 'director');
      await send(foreignDirector, stranger.id, await picture()).expect(200);

      await read(secretary, stranger.id).expect(404);
      await send(secretary, stranger.id, await picture()).expect(404);
      await request(app)
        .delete(`/api/students/${stranger.id}/photo`)
        .set('Authorization', secretary)
        .expect(404);
      await request(app).get(`/api/students/${stranger.id}/photo`).expect(401);

      await read(foreignDirector, stranger.id).expect(200);
    });
  });

  describe('the photo of the enrolment file', () => {
    const files = new Map<string, Buffer>();
    beforeEach(() => {
      files.clear();
      vi.spyOn(storage, 'get').mockImplementation(async (key) => {
        const file = files.get(key);
        if (!file) throw new Error(`no such file: ${key}`);
        return new Uint8Array(file);
      });
    });
    afterEach(() => vi.restoreAllMocks());

    const enrolmentPhoto = async (status: 'validated' | 'pending', body?: Buffer) => {
      const [enrollment] = await db
        .select()
        .from(enrollments)
        .where(eq(enrollments.studentId, student.id));
      const key = `schools/${tenant.subSchoolId}/enrollments/${enrollment!.id}/${randomUUID()}.png`;
      const bytes = body ?? (await picture('png'));
      files.set(key, bytes);
      await db.insert(attachments).values({
        attachableType: 'enrollment',
        attachableId: enrollment!.id,
        category: 'student_photo',
        key,
        filename: 'photo.png',
        mimeType: 'image/png',
        size: bytes.length,
        uploadedBy: randomUUID(),
        status,
      });
    };

    it('counts when the student has none of their own, and only once validated', async () => {
      await enrolmentPhoto('pending');
      await read(secretary, student.id).expect(404);

      await enrolmentPhoto('validated');

      await read(secretary, student.id).expect(200);
      expect((await listed()).find((s) => s.id === student.id)?.hasPhoto).toBe(true);
    });

    it('gives way to the photo sent for the student', async () => {
      await enrolmentPhoto('validated', await picture('png', undefined, '#00f'));
      await send(secretary, student.id, await picture('jpeg', undefined, '#f00')).expect(200);

      const bytes = Buffer.from(
        (await read(secretary, student.id).expect(200)).body.data.photo.split(',')[1],
        'base64',
      );
      const { dominant } = await sharp(bytes).stats();
      expect(dominant.r).toBeGreaterThan(dominant.b);
    });

    it('is no photo at all when the file cannot be read', async () => {
      await enrolmentPhoto('validated', Buffer.from('not a picture'));

      await read(secretary, student.id).expect(404);
    });
  });
});
