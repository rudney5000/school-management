import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { createApp } from '@/app';
import { db } from '@/db';
import { countries, enrollments, payments, students } from '@/db/schema';
import { bearer } from '../setup/auth';
import {
  createAcademicPeriod,
  createClass,
  createEnrollment,
  createParent,
  createPayment,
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

describe('school fees', () => {
  let tenant: Tenant;
  let klass: { id: string };
  let student: { id: string };
  let director: string;
  let secretary: string;

  /** A fee line; of the whole year unless the test says it is monthly. */
  const addFee = (token: string, classId: string, body: object) =>
    request(app)
      .post(`/api/fees/classes/${classId}/items`)
      .set('Authorization', token)
      .send({ frequency: 'YEARLY', ...body });
  const summary = async (classId = klass.id) =>
    (
      await request(app)
        .get(`/api/fees/classes/${classId}`)
        .set('Authorization', director)
        .expect(200)
    ).body.data;
  const account = async (studentId = student.id) =>
    (
      await request(app)
        .get(`/api/fees/students/${studentId}`)
        .set('Authorization', director)
        .expect(200)
    ).body.data;
  /** A payment; for the fees of the year unless the test names months. */
  const collect = (token: string, studentId: string, body: object) =>
    request(app)
      .post(`/api/fees/students/${studentId}/payments`)
      .set('Authorization', token)
      .send({ months: ['YEAR'], ...body });

  beforeEach(async () => {
    tenant = await createTenant();
    klass = await createClass(tenant.subSchoolId);
    student = await createStudent(tenant.subSchoolId);
    await createEnrollment(student.id, klass.id);
    director = (await tokenFor(tenant, 'director')).header;
    secretary = (await tokenFor(tenant, 'secretary')).header;
  });

  describe('what a class owes', () => {
    it('lists the fee lines and what each enrolled student owes, has paid and still owes', async () => {
      await addFee(director, klass.id, { label: 'Frais scolaires', amount: 50000.5 }).expect(201);
      await addFee(director, klass.id, { label: 'Inscription', amount: 10000 }).expect(201);
      await collect(secretary, student.id, { amount: 20000.25 }).expect(201);

      const data = await summary();

      expect(data.items.map((i: { label: string }) => i.label)).toEqual([
        'Frais scolaires',
        'Inscription',
      ]);
      expect(data.students).toEqual([
        expect.objectContaining({
          studentId: student.id,
          due: 60000.5,
          paid: 20000.25,
          balance: 40000.25,
          status: 'partial',
        }),
      ]);
      expect(data.totals).toEqual({ due: 60000.5, paid: 20000.25, balance: 40000.25 });
    });

    it('moves a student from unpaid to partial to paid, and keeps the cents exact', async () => {
      await addFee(director, klass.id, { label: 'Frais', amount: 0.3 }).expect(201);
      const status = async () => (await summary()).students[0].status;

      expect(await status()).toBe('unpaid');
      await collect(secretary, student.id, { amount: 0.1 }).expect(201);
      expect(await status()).toBe('partial');
      await collect(secretary, student.id, { amount: 0.2 }).expect(201);

      expect(await status()).toBe('paid');
      expect((await summary()).students[0].balance).toBe(0);
    });

    it('adds up the classes a student is enrolled in, and ignores an enrollment that was removed', async () => {
      const other = await createClass(tenant.subSchoolId);
      const removed = await createClass(tenant.subSchoolId);
      await createEnrollment(student.id, other.id);
      const old = await createEnrollment(student.id, removed.id);
      await db
        .update(enrollments)
        .set({ archivedAt: new Date() })
        .where(eq(enrollments.id, old.id));
      await addFee(director, klass.id, { label: 'A', amount: 100 }).expect(201);
      await addFee(director, other.id, { label: 'B', amount: 250 }).expect(201);
      await addFee(director, removed.id, { label: 'C', amount: 9999 }).expect(201);

      expect((await account()).due).toBe(350);
    });

    it("names the school's currency, from the country it was registered in", async () => {
      await db.update(countries).set({ code: 'COG', name: 'Congo' });

      expect((await summary()).currency).toBe('FCFA');
    });
  });

  describe('setting the fees', () => {
    it('lets the director change and remove a line, and nobody else', async () => {
      const item = (await addFee(director, klass.id, { label: 'Frais', amount: 100 }).expect(201))
        .body.data;

      await request(app)
        .patch(`/api/fees/items/${item.id}`)
        .set('Authorization', director)
        .send({ label: 'Frais scolaires', amount: 120 })
        .expect(200);
      expect((await summary()).items[0]).toMatchObject({ label: 'Frais scolaires', amount: 120 });

      for (const role of ['secretary', 'teacher', 'parent', 'student'] as const) {
        const { header } = await tokenFor(tenant, role);
        await addFee(header, klass.id, { label: 'x', amount: 1 }).expect(403);
        await request(app)
          .patch(`/api/fees/items/${item.id}`)
          .set('Authorization', header)
          .send({ amount: 1 })
          .expect(403);
        await request(app)
          .delete(`/api/fees/items/${item.id}`)
          .set('Authorization', header)
          .expect(403);
      }

      await request(app)
        .delete(`/api/fees/items/${item.id}`)
        .set('Authorization', director)
        .expect(204);
      expect((await summary()).items).toEqual([]);
    });

    it.each([
      ['a zero amount', { label: 'x', amount: 0 }],
      ['a negative amount', { label: 'x', amount: -5 }],
      ['three decimals', { label: 'x', amount: 1.005 }],
      ['an absurd amount', { label: 'x', amount: 1e12 }],
      ['no label', { label: '  ', amount: 10 }],
      ['an amount as text', { label: 'x', amount: '10' }],
      ['an unknown frequency', { label: 'x', amount: 10, frequency: 'WEEKLY' }],
    ])('refuses %s', async (_name, body) => {
      await addFee(director, klass.id, body).expect(400);
    });

    it("refuses a term of another school's calendar", async () => {
      const foreign = await createTenant();
      const period = await createAcademicPeriod(foreign.subSchoolId);

      await addFee(director, klass.id, {
        label: 'x',
        amount: 10,
        academicPeriodId: period.id,
      }).expect(400);

      const own = await createAcademicPeriod(tenant.subSchoolId);
      await addFee(director, klass.id, { label: 'x', amount: 10, academicPeriodId: own.id }).expect(
        201,
      );
    });
  });

  describe('taking a payment', () => {
    it('is open to the secretary, the admin and the director, and records who and how', async () => {
      const { id: secretaryId, header } = await tokenFor(tenant, 'secretary');
      const res = await collect(header, student.id, {
        amount: 5000,
        method: 'MOBILE_MONEY',
        paymentDate: '2026-12-01',
        description: 'Premier versement',
      }).expect(201);

      const [stored] = await db.select().from(payments);
      expect(stored).toMatchObject({
        amount: '5000.00',
        type: 'TUITION',
        status: 'PAID',
        method: 'MOBILE_MONEY',
        receivedBy: secretaryId,
        description: 'Premier versement',
        feeMonth: null,
      });
      expect(res.body.data).toMatchObject({ amount: 5000, months: ['YEAR'] });
      for (const role of ['admin', 'director'] as const) {
        const { header: other } = await tokenFor(tenant, role);
        await collect(other, student.id, { amount: 1 }).expect(201);
      }
    });

    it('says what is left once the payment is counted', async () => {
      await addFee(director, klass.id, { label: 'Frais', amount: 1000 }).expect(201);

      const res = await collect(secretary, student.id, { amount: 300 }).expect(201);

      expect(res.body.data.balance).toBe(700);
    });

    it('is refused to the teacher, the parent and the student', async () => {
      const parent = await createParent(tenant.subSchoolId);
      await linkParentToStudent(parent.id, student.id);

      for (const [role, links] of [
        ['teacher', {}],
        ['parent', { parentId: parent.id }],
        ['student', { studentId: student.id }],
      ] as const) {
        const { header } = await tokenFor(tenant, role, links);
        await collect(header, student.id, { amount: 10 }).expect(403);
      }
      expect(await db.select().from(payments)).toEqual([]);
    });

    it.each([
      ['no amount', {}],
      ['no month', { amount: 10, months: [] }],
      ['a month badly written', { amount: 10, months: ['12/2026'] }],
      ['a month that does not exist', { amount: 10, months: ['2026-13'] }],
      ['the same month twice', { amount: 10, months: ['2026-10', '2026-10'] }],
      ['a zero amount', { amount: 0 }],
      ['a negative amount', { amount: -1 }],
      ['an unknown method', { amount: 10, method: 'CHEQUE' }],
      ['a badly written date', { amount: 10, paymentDate: '01/12/2026' }],
    ])('refuses %s', async (_name, body) => {
      await collect(secretary, student.id, body).expect(400);
    });

    it('lets the director cancel a payment taken by mistake, once', async () => {
      await addFee(director, klass.id, { label: 'Frais', amount: 1000 }).expect(201);
      const { receiptId } = (await collect(secretary, student.id, { amount: 400 }).expect(201)).body
        .data;

      await request(app)
        .post(`/api/fees/payments/${receiptId}/cancel`)
        .set('Authorization', secretary)
        .expect(403);
      await request(app)
        .post(`/api/fees/payments/${receiptId}/cancel`)
        .set('Authorization', director)
        .expect(204);

      const after = await account();
      expect(after).toMatchObject({ paid: 0, balance: 1000 });
      // It stays on the account, marked as given back.
      expect(after.receipts).toEqual([
        expect.objectContaining({ id: receiptId, status: 'REFUNDED', amount: 400 }),
      ]);
      await request(app)
        .post(`/api/fees/payments/${receiptId}/cancel`)
        .set('Authorization', director)
        .expect(409);
    });

    it('leaves other payments (canteen, uniform) out of the school fees', async () => {
      await addFee(director, klass.id, { label: 'Frais', amount: 1000 }).expect(201);
      const [canteen] = await db
        .insert(payments)
        .values({ studentId: student.id, amount: '300.00', type: 'CANTEEN', status: 'PAID' })
        .returning();
      await db
        .insert(payments)
        .values({ studentId: student.id, amount: '100.00', type: 'TUITION', status: 'PAID' });
      // A payment still pending is not money received.
      await createPayment(student.id, '999.00');

      const data = await account();

      expect(data.paid).toBe(100);
      expect(data.receipts.map((r: { id: string }) => r.id)).not.toContain(canteen!.id);
    });
  });

  describe('month by month', () => {
    /** A monthly fee line, and the months of the school year. */
    const monthly = async (amount: number) => {
      await addFee(director, klass.id, {
        label: 'Frais mensuels',
        amount,
        frequency: 'MONTHLY',
      }).expect(201);
      return (await summary()).months as string[];
    };
    const monthRow = async (month: string, studentId = student.id) =>
      (await account(studentId)).months.find((row: { month: string }) => row.month === month);

    it('owes the monthly fee every month of the school year', async () => {
      const months = await monthly(10000);

      expect(months.length).toBeGreaterThanOrEqual(10);
      expect([...months].sort()).toEqual(months);
      expect((await account()).due).toBe(10000 * months.length);
      expect(await monthRow(months[0]!)).toMatchObject({ due: 10000, paid: 0, status: 'unpaid' });
    });

    it('settles one month with a payment for that month', async () => {
      const [first, second] = await monthly(10000);

      await collect(secretary, student.id, { amount: 4000, months: [first] }).expect(201);
      expect(await monthRow(first!)).toMatchObject({ paid: 4000, status: 'partial' });

      await collect(secretary, student.id, { amount: 6000, months: [first] }).expect(201);
      expect(await monthRow(first!)).toMatchObject({ paid: 10000, status: 'paid' });
      expect(await monthRow(second!)).toMatchObject({ paid: 0, status: 'unpaid' });
    });

    it('reads a class for one month, and for the whole year', async () => {
      const mate = await createStudent(tenant.subSchoolId);
      await createEnrollment(mate.id, klass.id);
      const [first, second] = await monthly(10000);
      await collect(secretary, student.id, { amount: 10000, months: [first] }).expect(201);

      const month = (
        await request(app)
          .get(`/api/fees/classes/${klass.id}?month=${first}`)
          .set('Authorization', director)
          .expect(200)
      ).body.data;
      const other = (
        await request(app)
          .get(`/api/fees/classes/${klass.id}?month=${second}`)
          .set('Authorization', director)
          .expect(200)
      ).body.data;

      const status = (
        data: { students: Array<{ studentId: string; status: string }> },
        id: string,
      ) => data.students.find((row) => row.studentId === id)?.status;
      expect(month.month).toBe(first);
      expect(status(month, student.id)).toBe('paid');
      expect(status(month, mate.id)).toBe('unpaid');
      expect(status(other, student.id)).toBe('unpaid');
      expect(month.totals).toEqual({ due: 20000, paid: 10000, balance: 10000 });
    });

    it('spreads one payment over the months it names, each up to what it owes', async () => {
      const [first, second, third] = await monthly(10000);

      const res = await collect(secretary, student.id, {
        amount: 25000,
        months: [third, first, second],
      }).expect(201);

      // One receipt, whatever the order the months were given in.
      expect(res.body.data.months).toEqual([first, second, third]);
      expect(await monthRow(first!)).toMatchObject({ paid: 10000, status: 'paid' });
      expect(await monthRow(second!)).toMatchObject({ paid: 10000, status: 'paid' });
      expect(await monthRow(third!)).toMatchObject({ paid: 5000, status: 'partial' });
      const { receipts } = await account();
      expect(receipts).toHaveLength(1);
      expect(receipts[0]).toMatchObject({ amount: 25000, months: [first, second, third] });
    });

    it('keeps what is left on the last month when the payment is more than they owe', async () => {
      const [first, second] = await monthly(10000);

      await collect(secretary, student.id, { amount: 40000, months: [first, second] }).expect(201);

      expect(await monthRow(first!)).toMatchObject({ paid: 10000 });
      expect(await monthRow(second!)).toMatchObject({ paid: 30000, status: 'paid' });
    });

    it('does not pay a month twice: a month already settled takes nothing', async () => {
      const [first, second] = await monthly(10000);
      await collect(secretary, student.id, { amount: 10000, months: [first] }).expect(201);

      await collect(secretary, student.id, { amount: 10000, months: [first, second] }).expect(201);

      expect(await monthRow(first!)).toMatchObject({ paid: 10000 });
      expect(await monthRow(second!)).toMatchObject({ paid: 10000 });
      expect((await account()).receipts).toHaveLength(2);
    });

    it('settles the fees of the year first, then the months', async () => {
      const [first] = await monthly(10000);
      await addFee(director, klass.id, { label: 'Inscription', amount: 5000 }).expect(201);

      await collect(secretary, student.id, { amount: 12000, months: [first, 'YEAR'] }).expect(201);

      const data = await account();
      expect(data.yearly).toMatchObject({ due: 5000, paid: 5000, status: 'paid' });
      expect(await monthRow(first!)).toMatchObject({ paid: 7000, status: 'partial' });
    });

    it('cancels the whole receipt, every month of it, once', async () => {
      const [first, second] = await monthly(10000);
      const { receiptId } = (
        await collect(secretary, student.id, { amount: 20000, months: [first, second] }).expect(201)
      ).body.data;

      await request(app)
        .post(`/api/fees/payments/${receiptId}/cancel`)
        .set('Authorization', director)
        .expect(204);

      expect(await monthRow(first!)).toMatchObject({ paid: 0, status: 'unpaid' });
      expect(await monthRow(second!)).toMatchObject({ paid: 0, status: 'unpaid' });
      expect((await account()).receipts).toEqual([
        expect.objectContaining({ id: receiptId, status: 'REFUNDED', amount: 20000 }),
      ]);
      await request(app)
        .post(`/api/fees/payments/${receiptId}/cancel`)
        .set('Authorization', director)
        .expect(409);
    });

    it('counts a payment that names no month, from before months, for the year', async () => {
      await monthly(10000);
      await db
        .insert(payments)
        .values({ studentId: student.id, amount: '7000.00', type: 'TUITION', status: 'PAID' });

      const data = await account();

      expect(data.paid).toBe(7000);
      expect(data.receipts[0].months).toEqual(['YEAR']);
    });

    it('refuses a month in a class read that is not a month', async () => {
      await request(app)
        .get(`/api/fees/classes/${klass.id}?month=octobre`)
        .set('Authorization', director)
        .expect(400);
    });
  });

  describe('finding a student', () => {
    const find = (token: string, q: string) =>
      request(app).get('/api/fees/search').query({ q }).set('Authorization', token);

    it('finds by a part of the first or the last name, any case, with the class', async () => {
      const grace = await createStudent(tenant.subSchoolId);
      await db.execute(
        sql`update students set first_name = 'Grace', last_name = 'Mukendi' where id = ${grace.id}`,
      );
      await createEnrollment(grace.id, klass.id);

      for (const q of ['grac', 'MUKEN', 'grace mu', 'mukendi gr']) {
        const res = await find(secretary, q).expect(200);
        expect(res.body.data, q).toEqual([
          expect.objectContaining({ id: grace.id, classes: [expect.any(String)] }),
        ]);
      }
      expect((await find(secretary, 'zzzz').expect(200)).body.data).toEqual([]);
    });

    it('answers nothing to less than two letters, and takes % and _ as letters', async () => {
      expect((await find(secretary, 'a').expect(200)).body.data).toEqual([]);
      expect((await find(secretary, '%%').expect(200)).body.data).toEqual([]);
      expect((await find(secretary, '__').expect(200)).body.data).toEqual([]);
    });

    it('finds nobody in another school, and is refused to those who do not take payments', async () => {
      const foreign = await createTenant();
      const stranger = await createStudent(foreign.subSchoolId);
      const name = (await db.select().from(students).where(eq(students.id, stranger.id)))[0]!;

      expect((await find(director, name.lastName).expect(200)).body.data).toEqual([]);
      for (const role of ['teacher', 'parent', 'student'] as const) {
        const { header } = await tokenFor(tenant, role);
        await find(header, 'ab').expect(403);
      }
    });
  });

  describe('who sees an account', () => {
    it('shows a parent their children, and a student themselves, and nobody else', async () => {
      const sibling = await createStudent(tenant.subSchoolId);
      await createEnrollment(sibling.id, klass.id);
      const parent = await createParent(tenant.subSchoolId);
      await linkParentToStudent(parent.id, student.id);
      const parentToken = (await tokenFor(tenant, 'parent', { parentId: parent.id })).header;
      const studentToken = (await tokenFor(tenant, 'student', { studentId: student.id })).header;
      const get = (token: string, id: string) =>
        request(app).get(`/api/fees/students/${id}`).set('Authorization', token);

      await get(parentToken, student.id).expect(200);
      await get(parentToken, sibling.id).expect(403);
      await get(studentToken, student.id).expect(200);
      await get(studentToken, sibling.id).expect(403);
    });

    it('is refused to a teacher, and the class summary to a parent', async () => {
      const parent = await createParent(tenant.subSchoolId);
      await linkParentToStudent(parent.id, student.id);
      const teacher = (await tokenFor(tenant, 'teacher')).header;
      const parentToken = (await tokenFor(tenant, 'parent', { parentId: parent.id })).header;

      await request(app)
        .get(`/api/fees/students/${student.id}`)
        .set('Authorization', teacher)
        .expect(403);
      await request(app)
        .get(`/api/fees/classes/${klass.id}`)
        .set('Authorization', teacher)
        .expect(403);
      await request(app)
        .get(`/api/fees/classes/${klass.id}`)
        .set('Authorization', parentToken)
        .expect(403);
    });
  });

  describe('between schools', () => {
    it("reads, changes and collects nothing in another school's classes, students or payments", async () => {
      const foreign = await createTenant();
      const foreignClass = await createClass(foreign.subSchoolId);
      const foreignStudent = await createStudent(foreign.subSchoolId);
      await createEnrollment(foreignStudent.id, foreignClass.id);
      const foreignDirector = (await tokenFor(foreign, 'director')).header;
      const foreignFee = (
        await addFee(foreignDirector, foreignClass.id, { label: 'Frais', amount: 100 }).expect(201)
      ).body.data;
      const foreignReceipt = (
        await collect(foreignDirector, foreignStudent.id, { amount: 50 }).expect(201)
      ).body.data.receiptId;

      await request(app)
        .get(`/api/fees/classes/${foreignClass.id}`)
        .set('Authorization', director)
        .expect(404);
      await addFee(director, foreignClass.id, { label: 'x', amount: 1 }).expect(404);
      await request(app)
        .patch(`/api/fees/items/${foreignFee.id}`)
        .set('Authorization', director)
        .send({ amount: 1 })
        .expect(404);
      await request(app)
        .delete(`/api/fees/items/${foreignFee.id}`)
        .set('Authorization', director)
        .expect(404);
      await request(app)
        .get(`/api/fees/students/${foreignStudent.id}`)
        .set('Authorization', director)
        .expect(404);
      await collect(director, foreignStudent.id, { amount: 1 }).expect(404);
      await request(app)
        .post(`/api/fees/payments/${foreignReceipt}/cancel`)
        .set('Authorization', director)
        .expect(404);

      // Nothing of it moved.
      const theirs = (
        await request(app)
          .get(`/api/fees/classes/${foreignClass.id}`)
          .set('Authorization', foreignDirector)
          .expect(200)
      ).body.data;
      expect(theirs.students[0]).toMatchObject({ due: 100, paid: 50 });
    });
  });
});
