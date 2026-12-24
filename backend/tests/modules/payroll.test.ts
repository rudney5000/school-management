import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createApp } from '@/app';
import { db } from '@/db';
import { teacherSchools, workers } from '@/db/schema';
import { bearer } from '../setup/auth';
import {
  createTeacherIn,
  createTenant,
  createUser,
  createWorker,
  type Tenant,
} from '../setup/factories';

const app = createApp();

type Role = 'admin' | 'director' | 'secretary' | 'teacher' | 'parent' | 'student';

async function tokenFor(tenant: Tenant, role: Role) {
  const user = await createUser(role);
  return bearer({
    id: user.id,
    role,
    schoolId: tenant.schoolId,
    subSchoolId: tenant.subSchoolId,
  });
}

type Line = {
  id: string;
  kind: 'teacher' | 'worker';
  name: string;
  baseAmount: number;
  bonus: number;
  deduction: number;
  amount: number;
  status: 'PENDING' | 'PAID' | 'CANCELLED';
};

describe('the payroll', () => {
  let tenant: Tenant;
  let director: string;
  let admin: string;
  let teacherId: string;
  let workerId: string;

  const generate = (month = '2026-12', token = director) =>
    request(app).post('/api/payroll/generate').set('Authorization', token).send({ month });
  const lines = async (month = '2026-12', token = director) =>
    (await request(app).get(`/api/payroll?month=${month}`).set('Authorization', token).expect(200))
      .body.data as { lines: Line[]; totals: { net: number; paid: number; pending: number } };
  const line = async (kind: 'teacher' | 'worker', month = '2026-12') =>
    (await lines(month)).lines.find((l) => l.kind === kind)!;
  const pay = (id: string, body: object = {}, token = director) =>
    request(app).post(`/api/payroll/${id}/pay`).set('Authorization', token).send(body);
  const journal = async () =>
    (
      await request(app)
        .get('/api/cash/journal?from=2026-12-01&to=2026-12-31')
        .set('Authorization', director)
        .expect(200)
    ).body.data;

  beforeEach(async () => {
    tenant = await createTenant();
    director = await tokenFor(tenant, 'director');
    admin = await tokenFor(tenant, 'admin');
    const { teacher } = await createTeacherIn(tenant.subSchoolId);
    teacherId = teacher.id;
    await db
      .update(teacherSchools)
      .set({ salary: '150000.00' })
      .where(eq(teacherSchools.teacherId, teacherId));
    const worker = await createWorker(tenant.subSchoolId);
    workerId = worker.id;
    await db.update(workers).set({ salary: '90000.00' }).where(eq(workers.id, workerId));
  });

  describe('opening a month', () => {
    it('writes a line for each teacher and each worker of the school, at their salary', async () => {
      const res = await generate().expect(201);

      expect(res.body.data).toEqual({ created: 2 });
      const { lines: all, totals } = await lines();
      expect(all.map((l) => [l.kind, l.baseAmount, l.amount, l.status]).sort()).toEqual([
        ['teacher', 150000, 150000, 'PENDING'],
        ['worker', 90000, 90000, 'PENDING'],
      ]);
      expect(totals).toEqual({ net: 240000, paid: 0, pending: 240000 });
    });

    it('can be done twice: nobody is written twice', async () => {
      await generate().expect(201);
      const again = await generate().expect(201);

      expect(again.body.data).toEqual({ created: 0 });
      expect((await lines()).lines).toHaveLength(2);
    });

    it('takes a month at a time, and keeps the months apart', async () => {
      await generate('2026-11').expect(201);

      expect((await lines('2026-12')).lines).toHaveLength(0);
      expect((await lines('2026-11')).lines).toHaveLength(2);
    });

    it('leaves out a teacher who has left, who is not hired yet, or who is at another school', async () => {
      const left = await createTeacherIn(tenant.subSchoolId);
      await db
        .update(teacherSchools)
        .set({ contractEndDate: '2026-10-31', salary: '1.00' })
        .where(eq(teacherSchools.teacherId, left.teacher.id));
      const later = await createTeacherIn(tenant.subSchoolId);
      await db
        .update(teacherSchools)
        .set({ hireDate: '2027-02-01', salary: '1.00' })
        .where(eq(teacherSchools.teacherId, later.teacher.id));
      const gone = await createTeacherIn(tenant.subSchoolId);
      await db
        .update(teacherSchools)
        .set({ isActive: false, salary: '1.00' })
        .where(eq(teacherSchools.teacherId, gone.teacher.id));
      const other = await createTenant();
      await createTeacherIn(other.subSchoolId);
      await createWorker(other.subSchoolId);

      const res = await generate().expect(201);

      expect(res.body.data).toEqual({ created: 2 });
    });

    it('writes a line with nothing to pay for someone whose salary is not known', async () => {
      await db.update(workers).set({ salary: null }).where(eq(workers.id, workerId));

      await generate().expect(201);

      expect((await line('worker')).baseAmount).toBe(0);
    });

    it('says the currency of the school', async () => {
      const res = await request(app)
        .get('/api/payroll?month=2026-12')
        .set('Authorization', director)
        .expect(200);

      expect(typeof res.body.data.currency).toBe('string');
    });

    it('refuses a month that is not one', async () => {
      await generate('2026-13').expect(400);
      await generate('12/2026').expect(400);
      await request(app).get('/api/payroll').set('Authorization', director).expect(400);
    });
  });

  describe('adjusting a line', () => {
    it('adds a bonus and takes a deduction off, and the net follows', async () => {
      await generate().expect(201);
      const target = await line('teacher');

      const res = await request(app)
        .patch(`/api/payroll/${target.id}`)
        .set('Authorization', director)
        .send({ bonus: 20000, deduction: 5000.5, note: 'Heures en plus, avance du mois' })
        .expect(200);

      expect(res.body.data).toMatchObject({ baseAmount: 150000, bonus: 20000, deduction: 5000.5 });
      expect(res.body.data.amount).toBe(164999.5);
      expect((await lines()).totals.net).toBe(254999.5);
    });

    it('sets the base of a month when the salary was not known', async () => {
      await db.update(workers).set({ salary: null }).where(eq(workers.id, workerId));
      await generate().expect(201);
      const target = await line('worker');

      const res = await request(app)
        .patch(`/api/payroll/${target.id}`)
        .set('Authorization', director)
        .send({ baseAmount: 60000 })
        .expect(200);

      expect(res.body.data.amount).toBe(60000);
    });

    it('can keep the base as the monthly salary of a worker, for the months to come', async () => {
      await db.update(workers).set({ salary: null }).where(eq(workers.id, workerId));
      await generate().expect(201);
      const target = await line('worker');

      await request(app)
        .patch(`/api/payroll/${target.id}`)
        .set('Authorization', director)
        .send({ baseAmount: 60000, saveAsSalary: true })
        .expect(200);

      const [saved] = await db.select().from(workers).where(eq(workers.id, workerId));
      expect(saved?.salary).toBe('60000.00');
      await generate('2027-01').expect(201);
      expect((await line('worker', '2027-01')).baseAmount).toBe(60000);
    });

    it('can keep it as the monthly salary of a teacher at this school only', async () => {
      await generate().expect(201);
      const target = await line('teacher');
      const other = await createTenant();
      await db.insert(teacherSchools).values({
        teacherId,
        subSchoolId: other.subSchoolId,
        hireDate: '2020-09-01',
        salary: '1.00',
      });

      await request(app)
        .patch(`/api/payroll/${target.id}`)
        .set('Authorization', director)
        .send({ baseAmount: 175000, saveAsSalary: true })
        .expect(200);

      const rows = await db
        .select()
        .from(teacherSchools)
        .where(eq(teacherSchools.teacherId, teacherId));
      const here = rows.find((row) => row.subSchoolId === tenant.subSchoolId);
      const there = rows.find((row) => row.subSchoolId === other.subSchoolId);
      expect(here?.salary).toBe('175000.00');
      expect(there?.salary).toBe('1.00');
    });

    it('keeps nothing unless asked: a base set for a month stays for that month', async () => {
      await generate().expect(201);
      const target = await line('worker');

      await request(app)
        .patch(`/api/payroll/${target.id}`)
        .set('Authorization', director)
        .send({ baseAmount: 70000 })
        .expect(200);

      const [unchanged] = await db.select().from(workers).where(eq(workers.id, workerId));
      expect(unchanged?.salary).toBe('90000.00');
    });

    it('refuses a net below zero, and amounts that are not amounts', async () => {
      await generate().expect(201);
      const target = await line('worker');
      const patch = (body: object) =>
        request(app).patch(`/api/payroll/${target.id}`).set('Authorization', director).send(body);

      await patch({ deduction: 90001 }).expect(422);
      await patch({ bonus: -1 }).expect(400);
      await patch({ bonus: 10.123 }).expect(400);
      await patch({}).expect(400);
    });

    it('is not possible once the line is paid', async () => {
      await generate().expect(201);
      const target = await line('teacher');
      await pay(target.id).expect(200);

      await request(app)
        .patch(`/api/payroll/${target.id}`)
        .set('Authorization', director)
        .send({ bonus: 1 })
        .expect(409);
    });
  });

  describe('paying', () => {
    it('marks the line paid and writes the salary among the expenses of the cash', async () => {
      await generate().expect(201);
      const target = await line('teacher');

      const res = await pay(target.id, {
        method: 'BANK_TRANSFER',
        paymentDate: '2026-12-20',
      }).expect(200);

      expect(res.body.data).toMatchObject({ status: 'PAID', method: 'BANK_TRANSFER' });
      const expenses = (
        await request(app)
          .get('/api/cash/expenses?category=SALARIES')
          .set('Authorization', director)
          .expect(200)
      ).body.data;
      expect(expenses).toHaveLength(1);
      expect(expenses[0]).toMatchObject({
        amount: 150000,
        method: 'BANK_TRANSFER',
        expenseDate: '2026-12-20',
      });
      expect(expenses[0].label).toContain('2026-12');
      expect((await journal()).expenses.byCategory.SALARIES).toBe(150000);
      expect((await lines()).totals).toEqual({ net: 240000, paid: 150000, pending: 90000 });
    });

    it('pays in cash by default, and cannot be paid twice', async () => {
      await generate().expect(201);
      const target = await line('worker');

      const res = await pay(target.id).expect(200);

      expect(res.body.data.method).toBe('CASH');
      await pay(target.id).expect(409);
    });

    it('refuses to pay a line with nothing to pay', async () => {
      await db.update(workers).set({ salary: null }).where(eq(workers.id, workerId));
      await generate().expect(201);

      await pay((await line('worker')).id).expect(422);
    });
  });

  describe('cancelling', () => {
    it('cancels a line that is waiting, with a reason, and it leaves the totals', async () => {
      await generate().expect(201);
      const target = await line('worker');
      const cancel = (body: object) =>
        request(app)
          .post(`/api/payroll/${target.id}/cancel`)
          .set('Authorization', director)
          .send(body);

      await cancel({}).expect(400);
      await cancel({ reason: 'A quitté l’école' }).expect(200);

      const { lines: all, totals } = await lines();
      expect(all.find((l) => l.id === target.id)?.status).toBe('CANCELLED');
      expect(totals).toEqual({ net: 150000, paid: 0, pending: 150000 });
    });

    it('cancels a paid line too, and voids the expense it wrote', async () => {
      await generate().expect(201);
      const target = await line('teacher');
      await pay(target.id).expect(200);

      await request(app)
        .post(`/api/payroll/${target.id}/cancel`)
        .set('Authorization', director)
        .send({ reason: 'Payé deux fois' })
        .expect(200);

      expect((await journal()).expenses.total).toBe(0);
      const kept = (
        await request(app)
          .get('/api/cash/expenses?includeVoided=true')
          .set('Authorization', director)
          .expect(200)
      ).body.data;
      expect(kept[0].voidReason).toContain('Payé deux fois');
    });

    it('lets a cancelled line be written again for the month', async () => {
      await generate().expect(201);
      const target = await line('worker');
      await request(app)
        .post(`/api/payroll/${target.id}/cancel`)
        .set('Authorization', director)
        .send({ reason: 'Erreur' })
        .expect(200);

      const again = await generate().expect(201);

      expect(again.body.data).toEqual({ created: 1 });
    });
  });

  describe('who may', () => {
    it('is for the director and the admin only: a salary is private', async () => {
      await generate().expect(201);
      const target = await line('teacher');
      for (const role of ['secretary', 'teacher', 'parent', 'student'] as const) {
        const token = await tokenFor(tenant, role);
        await generate('2026-12', token).expect(403);
        await request(app)
          .get('/api/payroll?month=2026-12')
          .set('Authorization', token)
          .expect(403);
        await pay(target.id, {}, token).expect(403);
      }
      await generate('2026-11', admin).expect(201);
      await request(app).get('/api/payroll?month=2026-12').expect(401);
    });

    it('never reaches another school', async () => {
      await generate().expect(201);
      const target = await line('teacher');
      const other = await createTenant();
      const theirs = await tokenFor(other, 'director');

      expect((await lines('2026-12', theirs)).lines).toHaveLength(0);
      await pay(target.id, {}, theirs).expect(404);
      await request(app)
        .patch(`/api/payroll/${target.id}`)
        .set('Authorization', theirs)
        .send({ bonus: 1 })
        .expect(404);
    });
  });

  it('knows the salary of a worker from the record of the worker', async () => {
    const res = await request(app)
      .patch(`/api/workers/${workerId}?subSchoolId=${tenant.subSchoolId}`)
      .set('Authorization', director)
      .send({ salary: 120000 });
    expect(res.status).toBe(200);

    await generate().expect(201);

    expect((await line('worker')).baseAmount).toBe(120000);
  });
  describe('who can read a salary', () => {
    const salaryIn = async (path: string, token: string) => {
      const res = await request(app).get(path).set('Authorization', token).expect(200);
      return (res.body.data as Array<{ salary?: string | null }>).map((row) => row.salary);
    };

    it('shows it to those who write it down, and hides it from the others', async () => {
      const staff = `/api/workers?subSchoolId=${tenant.subSchoolId}`;
      const teachersList = `/api/teachers?subSchoolId=${tenant.subSchoolId}`;

      for (const role of ['director', 'admin', 'secretary'] as const) {
        const token = await tokenFor(tenant, role);
        expect(await salaryIn(staff, token)).toContain('90000.00');
        expect(await salaryIn(teachersList, token)).toContain('150000.00');
      }
      for (const role of ['teacher', 'student'] as const) {
        const token = await tokenFor(tenant, role);
        expect(await salaryIn(teachersList, token)).not.toContain('150000.00');
        expect((await salaryIn(teachersList, token)).every((salary) => salary === undefined)).toBe(
          true,
        );
      }
      const teacher = await tokenFor(tenant, 'teacher');
      expect((await salaryIn(staff, teacher)).every((salary) => salary === undefined)).toBe(true);
    });

    it('hides it from a teacher who reads one record', async () => {
      const teacher = await tokenFor(tenant, 'teacher');
      const res = await request(app)
        .get(`/api/workers/${workerId}?subSchoolId=${tenant.subSchoolId}`)
        .set('Authorization', teacher)
        .expect(200);

      expect(res.body.data).not.toHaveProperty('salary');
    });
  });
});
