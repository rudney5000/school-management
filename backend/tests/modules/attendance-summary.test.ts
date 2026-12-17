import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import { studentAttendances, teacherAttendances } from '@/db/schema';
import { bearer } from '../setup/auth';
import { createStudent, createTeacherIn, createTenant, type Tenant } from '../setup/factories';

const app = createApp();

const as = (
  tenant: Tenant,
  role: 'director' | 'parent' | 'student',
  subSchoolId = tenant.subSchoolId,
) =>
  bearer({
    id: crypto.randomUUID(),
    email: `${role}@test.local`,
    role,
    schoolId: tenant.schoolId,
    subSchoolId,
  });

const summary = (tenant: Tenant, from: string, to: string, subSchoolId = tenant.subSchoolId) =>
  request(app)
    .get(`/api/attendances/summary?subSchoolId=${subSchoolId}&from=${from}&to=${to}`)
    .set('Authorization', as(tenant, 'director'));

const none = { present: 0, absent: 0, late: 0, excused: 0 };

describe('GET /api/attendances/summary', () => {
  let tenant: Tenant;

  beforeEach(async () => {
    tenant = await createTenant();
  });

  const markStudents = async (date: string, statuses: ('PRESENT' | 'ABSENT' | 'LATE')[]) => {
    for (const status of statuses) {
      const student = await createStudent(tenant.subSchoolId);
      await db
        .insert(studentAttendances)
        .values({ subSchoolId: tenant.subSchoolId, studentId: student.id, date, status });
    }
  };

  it('answers zeros and no month when nothing was recorded', async () => {
    const res = await summary(tenant, '2026-12-01', '2026-12-31').expect(200);

    expect(res.body.data).toEqual({ students: none, teachers: none, months: [] });
  });

  it('counts students and teachers by status and by month, within the period', async () => {
    await markStudents('2026-11-10', ['PRESENT', 'ABSENT']);
    await markStudents('2026-12-02', ['PRESENT', 'PRESENT', 'LATE']);
    await markStudents('2026-10-30', ['PRESENT']); // before the period
    const { teacher } = await createTeacherIn(tenant.subSchoolId);
    await db.insert(teacherAttendances).values({
      subSchoolId: tenant.subSchoolId,
      teacherId: teacher.id,
      date: '2026-12-02',
      status: 'EXCUSED',
    });

    const res = await summary(tenant, '2026-11-01', '2026-12-31').expect(200);

    expect(res.body.data.students).toEqual({ present: 3, absent: 1, late: 1, excused: 0 });
    expect(res.body.data.teachers).toEqual({ ...none, excused: 1 });
    expect(res.body.data.months).toEqual([
      { month: '2026-11', students: { ...none, present: 1, absent: 1 }, teachers: none },
      {
        month: '2026-12',
        students: { ...none, present: 2, late: 1 },
        teachers: { ...none, excused: 1 },
      },
    ]);
  });

  it('counts more records than one page of the list holds', async () => {
    await markStudents('2026-12-02', Array<'PRESENT'>(120).fill('PRESENT'));

    const res = await summary(tenant, '2026-12-01', '2026-12-31').expect(200);

    expect(res.body.data.students.present).toBe(120);
  });

  it('never answers with the figures of another school', async () => {
    const other = await createTenant();
    await markStudents('2026-12-02', ['PRESENT']);

    // An account tied to a school reads its own, whatever the address asks for.
    const own = await summary(tenant, '2026-12-01', '2026-12-31', other.subSchoolId).expect(200);
    expect(own.body.data.students.present).toBe(1);

    // One that covers the whole group may only name a school of its group.
    await request(app)
      .get(
        `/api/attendances/summary?subSchoolId=${other.subSchoolId}&from=2026-12-01&to=2026-12-31`,
      )
      .set('Authorization', as(tenant, 'director', ''))
      .expect(403);
  });

  it('is refused to students and parents', async () => {
    for (const role of ['student', 'parent'] as const) {
      await request(app)
        .get(
          `/api/attendances/summary?subSchoolId=${tenant.subSchoolId}&from=2026-12-01&to=2026-12-31`,
        )
        .set('Authorization', as(tenant, role))
        .expect(403);
    }
  });

  it('rejects a period that ends before it starts', async () => {
    await summary(tenant, '2026-12-31', '2026-12-01').expect(400);
  });
});

describe('attendance lists, paged and filtered by person', () => {
  it('gives every record of the people asked for, each once, across pages', async () => {
    const tenant = await createTenant();
    const days = ['2026-12-01', '2026-12-02', '2026-12-03'];
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) {
      const student = await createStudent(tenant.subSchoolId);
      ids.push(student.id);
      await db.insert(studentAttendances).values(
        days.map((date) => ({
          subSchoolId: tenant.subSchoolId,
          studentId: student.id,
          date,
          status: 'PRESENT' as const,
        })),
      );
    }
    const asked = ids.slice(0, 3);

    const seen: { id: string; studentId: string }[] = [];
    for (let page = 1; page <= 3; page++) {
      const res = await request(app)
        .get(
          `/api/attendances/students?subSchoolId=${tenant.subSchoolId}&ids=${asked.join(',')}&page=${page}&limit=4`,
        )
        .set('Authorization', as(tenant, 'director'))
        .expect(200);
      expect(res.body.data.total).toBe(9);
      seen.push(...res.body.data.data);
    }

    expect(new Set(seen.map((r) => r.id)).size).toBe(9);
    expect(new Set(seen.map((r) => r.studentId))).toEqual(new Set(asked));
  });

  it('refuses ids that are not ids', async () => {
    const tenant = await createTenant();

    await request(app)
      .get(`/api/attendances/students?subSchoolId=${tenant.subSchoolId}&ids=abc`)
      .set('Authorization', as(tenant, 'director'))
      .expect(400);
  });
});
