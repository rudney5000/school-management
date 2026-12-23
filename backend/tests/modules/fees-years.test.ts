import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createApp } from '@/app';
import { db } from '@/db';
import { enrollments, payments } from '@/db/schema';
import { schoolYearOf } from '@/shared/utils/school-year';
import { bearer } from '../setup/auth';
import {
  createClass,
  createStudent,
  createTenant,
  createUser,
  type Tenant,
} from '../setup/factories';

const app = createApp();

const NOW = schoolYearOf(new Date());
const FIRST = Number(NOW.slice(0, 4));
const THIS_YEAR_MONTH = `${FIRST}-10`;
const LAST_YEAR_MONTH = `${FIRST - 3}-10`;
const LAST_YEAR = `${FIRST - 3}-${FIRST - 2}`;

describe('what a student has paid, year by year', () => {
  let tenant: Tenant;
  let director: string;
  let student: { id: string };

  const pay = (feeMonth: string | null, feeYear: string | null, amount = '50.00') =>
    db.insert(payments).values({
      studentId: student.id,
      amount,
      type: 'TUITION',
      status: 'PAID',
      feeMonth,
      feeYear,
    });
  const account = async () =>
    (
      await request(app)
        .get(`/api/fees/students/${student.id}`)
        .set('Authorization', director)
        .expect(200)
    ).body.data;

  beforeEach(async () => {
    tenant = await createTenant();
    const user = await createUser('director');
    director = bearer({
      id: user.id,
      role: 'director',
      schoolId: tenant.schoolId,
      subSchoolId: tenant.subSchoolId,
    });
    const klass = await createClass(tenant.subSchoolId);
    student = await createStudent(tenant.subSchoolId);
    await db.insert(enrollments).values({ studentId: student.id, classId: klass.id });
    // 200 for the whole year, and 100 a month.
    await request(app)
      .post(`/api/fees/classes/${klass.id}/items`)
      .set('Authorization', director)
      .send({ label: 'Inscription', frequency: 'YEARLY', amount: 200 })
      .expect(201);
    await request(app)
      .post(`/api/fees/classes/${klass.id}/items`)
      .set('Authorization', director)
      .send({ label: 'Scolarité', frequency: 'MONTHLY', amount: 100 })
      .expect(201);
  });

  it('does not count what was paid for the whole of a year gone by', async () => {
    await pay(null, LAST_YEAR);

    const data = await account();

    expect(data.yearly.paid).toBe(0);
    expect(data.paid).toBe(0);
  });

  it('does not count the months paid in a year gone by', async () => {
    await pay(LAST_YEAR_MONTH, null);

    const data = await account();

    expect(data.paid).toBe(0);
    expect(data.balance).toBe(data.due);
  });

  it('counts what was paid for this year, whole year or months', async () => {
    await pay(null, NOW, '120.00');
    await pay(THIS_YEAR_MONTH, null, '30.00');

    const data = await account();

    expect(data.yearly.paid).toBe(120);
    expect(data.paid).toBe(150);
  });

  it('keeps the year a payment of the whole year was taken for', async () => {
    await request(app)
      .post(`/api/fees/students/${student.id}/payments`)
      .set('Authorization', director)
      .send({ amount: 80, months: ['YEAR'] })
      .expect(201);

    const [row] = await db.select().from(payments).where(eq(payments.studentId, student.id));

    expect(row?.feeMonth).toBeNull();
    expect(row?.feeYear).toBe(NOW);
  });

  it('keeps no year on the payment of a month: the month already tells it', async () => {
    await request(app)
      .post(`/api/fees/students/${student.id}/payments`)
      .set('Authorization', director)
      .send({ amount: 60, months: [THIS_YEAR_MONTH] })
      .expect(201);

    const [row] = await db.select().from(payments).where(eq(payments.studentId, student.id));

    expect(row?.feeMonth).toBe(THIS_YEAR_MONTH);
    expect(row?.feeYear).toBeNull();
  });

  it('takes the year of its date for a payment of the whole year that names none', async () => {
    const lastYear = new Date(Date.UTC(FIRST - 3, 9, 15));
    await db.insert(payments).values({
      studentId: student.id,
      amount: '90.00',
      type: 'TUITION',
      status: 'PAID',
      paymentDate: lastYear,
    });
    expect((await account()).paid).toBe(0);

    await db.insert(payments).values({
      studentId: student.id,
      amount: '40.00',
      type: 'TUITION',
      status: 'PAID',
      paymentDate: new Date(Date.UTC(FIRST, 9, 15)),
    });
    expect((await account()).paid).toBe(40);
  });
});
