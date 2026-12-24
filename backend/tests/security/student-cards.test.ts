import { randomUUID } from 'node:crypto';
import QRCode from 'qrcode';
import request from 'supertest';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { createApp } from '@/app';
import { nextSchoolYear } from '@/modules/promotions/promotions.service';
import { schoolYearOf } from '@/shared/utils/school-year';
import { db } from '@/db';
import { attachments, enrollments, studentCards, students } from '@/db/schema';
import { storage } from '@/config/storage';
import { bearer } from '../setup/auth';
import {
  createClass,
  createEnrollment,
  createStudent,
  createTenant,
  createUser,
  type Tenant,
} from '../setup/factories';

const app = createApp();
const BASE = 'https://app.example.org';

type Role = 'admin' | 'director' | 'secretary' | 'teacher' | 'parent' | 'student';

async function tokenFor(tenant: Tenant, role: Role) {
  const user = await createUser(role);
  return {
    id: user.id,
    header: bearer({
      id: user.id,
      role,
      schoolId: tenant.schoolId,
      subSchoolId: tenant.subSchoolId,
    }),
  };
}

describe('school cards', () => {
  let tenant: Tenant;
  let secretary: string;
  let director: string;
  let klass: { id: string; name: string };
  let student: { id: string };

  const issue = (token: string, studentIds: string[]) =>
    request(app).post('/api/cards/issue').set('Authorization', token).send({ studentIds });
  const verify = (id: string) => request(app).get(`/api/cards/verify/${id}`);
  const ofClass = async (classId = klass.id) =>
    (
      await request(app)
        .get(`/api/cards/classes/${classId}`)
        .set('Authorization', secretary)
        .expect(200)
    ).body.data;

  beforeEach(async () => {
    vi.stubEnv('APP_BASE_URL', BASE);
    tenant = await createTenant();
    secretary = (await tokenFor(tenant, 'secretary')).header;
    director = (await tokenFor(tenant, 'director')).header;
    klass = await createClass(tenant.subSchoolId);
    student = await createStudent(tenant.subSchoolId);
    await createEnrollment(student.id, klass.id);
  });
  afterEach(() => vi.unstubAllEnvs());

  describe('a class and its cards', () => {
    it('lists the students of the class with no card yet, and none with a photo', async () => {
      const data = await ofClass();

      expect(data.class).toEqual({ id: klass.id, name: klass.name });
      expect(data.schoolYear).toMatch(/^\d{4}-\d{4}$/);
      expect(data.students).toEqual([
        expect.objectContaining({ studentId: student.id, hasPhoto: false, card: null }),
      ]);
    });

    it('leaves out a student who is gone or who left the class', async () => {
      const gone = await createStudent(tenant.subSchoolId);
      await createEnrollment(gone.id, klass.id);
      await db.update(students).set({ deletedAt: new Date() }).where(eq(students.id, gone.id));
      const left = await createStudent(tenant.subSchoolId);
      const old = await createEnrollment(left.id, klass.id);
      await db
        .update(enrollments)
        .set({ archivedAt: new Date() })
        .where(eq(enrollments.id, old.id));

      const data = await ofClass();

      expect(data.students.map((s: { studentId: string }) => s.studentId)).toEqual([student.id]);
    });

    it('does not list a student who comes into the class only next year, nor one who has left it', async () => {
      const NOW = schoolYearOf(new Date());
      const coming = await createStudent(tenant.subSchoolId);
      const before = await createClass(tenant.subSchoolId);
      await db.insert(enrollments).values([
        { studentId: coming.id, classId: before.id, schoolYear: NOW },
        { studentId: coming.id, classId: klass.id, schoolYear: nextSchoolYear(NOW) },
      ]);
      const moved = await createStudent(tenant.subSchoolId);
      await db.insert(enrollments).values([
        { studentId: moved.id, classId: klass.id, schoolYear: '2020-2021' },
        { studentId: moved.id, classId: before.id, schoolYear: NOW },
      ]);

      const data = await ofClass();

      expect(data.students.map((s: { studentId: string }) => s.studentId)).toEqual([student.id]);
    });
  });

  describe('printing', () => {
    it('gives each student a card for the school year, with the QR code of its check page', async () => {
      const second = await createStudent(tenant.subSchoolId);
      await createEnrollment(second.id, klass.id);

      const res = await issue(secretary, [student.id, second.id]).expect(200);

      const { cards, schoolYear } = res.body.data;
      expect(cards).toHaveLength(2);
      for (const card of cards) {
        expect(card).toMatchObject({
          className: klass.name,
          schoolYear,
          photo: null,
          number: card.cardId.slice(0, 8).toUpperCase(),
        });
        // The QR code holds the address of the public check page, and only that.
        expect(card.qr).toBe(
          await QRCode.toDataURL(`${BASE}/verify/card/${card.cardId}`, {
            margin: 1,
            width: 320,
            errorCorrectionLevel: 'M',
          }),
        );
      }
      expect(await db.select().from(studentCards)).toHaveLength(2);
    });

    it('prints the class of this year, not the one of next year', async () => {
      const NOW = schoolYearOf(new Date());
      const coming = await createStudent(tenant.subSchoolId);
      const nextClass = await createClass(tenant.subSchoolId);
      await db.insert(enrollments).values([
        { studentId: coming.id, classId: klass.id, schoolYear: NOW },
        { studentId: coming.id, classId: nextClass.id, schoolYear: nextSchoolYear(NOW) },
      ]);

      const res = await issue(secretary, [coming.id]).expect(200);

      expect(res.body.data.cards[0].className).toBe(klass.name);
    });

    it('prints the same card again, however often it is asked for', async () => {
      const first = (await issue(secretary, [student.id]).expect(200)).body.data.cards[0];
      const again = (await issue(director, [student.id]).expect(200)).body.data.cards[0];

      expect(again.cardId).toBe(first.cardId);
      expect(await db.select().from(studentCards)).toHaveLength(1);
      expect((await ofClass()).students[0].card).toMatchObject({ id: first.cardId });
    });

    it('is open to the secretary, the admin and the director', async () => {
      for (const role of ['secretary', 'admin', 'director'] as const) {
        const { header } = await tokenFor(tenant, role);
        await issue(header, [student.id]).expect(200);
      }
    });

    it('prints a student without a class, and says so', async () => {
      const free = await createStudent(tenant.subSchoolId);

      const res = await issue(secretary, [free.id]).expect(200);

      expect(res.body.data.cards[0].className).toBeNull();
    });

    it('refuses a student who is gone, an unknown one, and a list that is empty or too long', async () => {
      const gone = await createStudent(tenant.subSchoolId);
      await db.update(students).set({ deletedAt: new Date() }).where(eq(students.id, gone.id));

      await issue(secretary, [gone.id]).expect(404);
      await issue(secretary, [randomUUID()]).expect(404);
      await issue(secretary, []).expect(400);
      await issue(
        secretary,
        Array.from({ length: 101 }, () => randomUUID()),
      ).expect(400);
      expect(await db.select().from(studentCards)).toEqual([]);
    });

    it('needs the address of the app, and prints nothing without it', async () => {
      vi.stubEnv('APP_BASE_URL', '');

      await issue(secretary, [student.id]).expect(503);
      expect(await db.select().from(studentCards)).toEqual([]);
    });
  });

  describe('the photo', () => {
    /** The files of the school, in memory: no storage server is needed to read a photo. */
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

    const photoOf = async (status: 'validated' | 'pending' | 'rejected', body?: Buffer) => {
      const [enrollment] = await db
        .select()
        .from(enrollments)
        .where(eq(enrollments.studentId, student.id));
      const key = `schools/${tenant.subSchoolId}/enrollments/${enrollment!.id}/${randomUUID()}.png`;
      const bytes =
        body ??
        (await sharp({ create: { width: 600, height: 900, channels: 3, background: '#c33' } })
          .png()
          .toBuffer());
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

    it('is the validated photo of the enrolment file, as a small picture', async () => {
      await photoOf('validated');

      expect((await ofClass()).students[0].hasPhoto).toBe(true);
      const { photo } = (await issue(secretary, [student.id]).expect(200)).body.data.cards[0];

      expect(photo).toMatch(/^data:image\/jpeg;base64,/);
      const picture = sharp(Buffer.from(photo.split(',')[1], 'base64'));
      expect(await picture.metadata()).toMatchObject({ width: 200, height: 260 });
    });

    it('is not a photo nobody validated, nor one that was rejected', async () => {
      await photoOf('pending');
      await photoOf('rejected');

      expect((await ofClass()).students[0].hasPhoto).toBe(false);
      expect(
        (await issue(secretary, [student.id]).expect(200)).body.data.cards[0].photo,
      ).toBeNull();
    });

    it('leaves the card without a photo when the file cannot be read, rather than failing', async () => {
      await photoOf('validated', Buffer.from('this is not a picture'));

      const res = await issue(secretary, [student.id]).expect(200);

      expect(res.body.data.cards[0].photo).toBeNull();
    });
  });

  describe('a card that is lost', () => {
    it('is cancelled by the director or the admin, once, and replaced at the next printing', async () => {
      const { cardId } = (await issue(secretary, [student.id]).expect(200)).body.data.cards[0];

      await request(app)
        .post(`/api/cards/${cardId}/revoke`)
        .set('Authorization', secretary)
        .expect(403);
      await request(app)
        .post(`/api/cards/${cardId}/revoke`)
        .set('Authorization', director)
        .expect(204);
      await request(app)
        .post(`/api/cards/${cardId}/revoke`)
        .set('Authorization', director)
        .expect(409);

      expect((await verify(cardId).expect(200)).body.data.status).toBe('revoked');
      expect((await ofClass()).students[0].card).toBeNull();
      const next = (await issue(secretary, [student.id]).expect(200)).body.data.cards[0];
      expect(next.cardId).not.toBe(cardId);
      expect((await verify(next.cardId).expect(200)).body.data.status).toBe('valid');
    });
  });

  describe('checking a card, with no account', () => {
    const printed = async () =>
      (await issue(secretary, [student.id]).expect(200)).body.data.cards[0] as {
        cardId: string;
        schoolYear: string;
      };

    it('says it is good, whose it is with the name half hidden, and nothing more', async () => {
      const { cardId, schoolYear } = await printed();

      const res = await verify(cardId).expect(200);

      expect(res.body.data).toEqual({
        number: cardId.slice(0, 8).toUpperCase(),
        status: 'valid',
        schoolName: expect.stringContaining('Sub-school'),
        schoolYear,
        studentName: expect.stringMatching(/^[A-Z]\*\*\* [A-Z]\*\*\*$/),
        className: klass.name,
      });
    });

    it('says a card of another school year is expired', async () => {
      const { cardId } = await printed();
      await db
        .update(studentCards)
        .set({ schoolYear: '2000-2001' })
        .where(eq(studentCards.id, cardId));

      expect((await verify(cardId).expect(200)).body.data.status).toBe('expired');
    });

    it('says a card is no good once its student is gone or has left the school', async () => {
      const { cardId } = await printed();

      await db.update(students).set({ isActive: false }).where(eq(students.id, student.id));
      expect((await verify(cardId).expect(200)).body.data.status).toBe('revoked');

      await db
        .update(students)
        .set({ isActive: true, deletedAt: new Date() })
        .where(eq(students.id, student.id));
      expect((await verify(cardId).expect(200)).body.data.status).toBe('revoked');
    });

    it('knows no card that was not printed, and refuses what is not an id', async () => {
      await verify(randomUUID()).expect(404);
      await verify('1234').expect(400);
    });
  });

  describe('who may', () => {
    it('is refused to a teacher, a parent and a student', async () => {
      const { cardId } = (await issue(secretary, [student.id]).expect(200)).body.data.cards[0];

      for (const role of ['teacher', 'parent', 'student'] as const) {
        const { header } = await tokenFor(tenant, role);
        await request(app)
          .get(`/api/cards/classes/${klass.id}`)
          .set('Authorization', header)
          .expect(403);
        await issue(header, [student.id]).expect(403);
        await request(app)
          .post(`/api/cards/${cardId}/revoke`)
          .set('Authorization', header)
          .expect(403);
      }
    });

    it('asks for an account to print, but not to check', async () => {
      await request(app)
        .post('/api/cards/issue')
        .send({ studentIds: [student.id] })
        .expect(401);
      await request(app).get(`/api/cards/classes/${klass.id}`).expect(401);
    });

    it("never reaches another school's classes, students or cards", async () => {
      const foreign = await createTenant();
      const foreignClass = await createClass(foreign.subSchoolId);
      const stranger = await createStudent(foreign.subSchoolId);
      await createEnrollment(stranger.id, foreignClass.id);
      const foreignDirector = (await tokenFor(foreign, 'director')).header;
      const theirs = (await issue(foreignDirector, [stranger.id]).expect(200)).body.data.cards[0];

      await request(app)
        .get(`/api/cards/classes/${foreignClass.id}`)
        .set('Authorization', secretary)
        .expect(404);
      await issue(secretary, [student.id, stranger.id]).expect(404);
      await request(app)
        .post(`/api/cards/${theirs.cardId}/revoke`)
        .set('Authorization', director)
        .expect(404);

      // Nothing of it moved: no card for ours, theirs still good.
      expect(
        await db.select().from(studentCards).where(eq(studentCards.studentId, student.id)),
      ).toEqual([]);
      expect((await verify(theirs.cardId).expect(200)).body.data.status).toBe('valid');
    });
  });
});
