import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db';
import { enrollments } from '@/db/schema';
import { isUniqueViolation } from '@/shared/utils/pg-errors';
import { schoolYearOf } from '@/shared/utils/school-year';
import { createClass, createEnrollment, createStudent, createTenant } from '../setup/factories';

describe('the school year of an enrollment', () => {
  let studentId: string;
  let classId: string;

  beforeEach(async () => {
    const tenant = await createTenant();
    studentId = (await createStudent(tenant.subSchoolId)).id;
    classId = (await createClass(tenant.subSchoolId)).id;
  });

  it('is the year of today when nobody gives one', async () => {
    const enrollment = await createEnrollment(studentId, classId);

    expect(enrollment!.schoolYear).toBe(schoolYearOf(new Date()));
  });

  it('lets a student who repeats a year be in the same class twice, a year apart', async () => {
    await db.insert(enrollments).values({ studentId, classId, schoolYear: '2024-2025' });
    await db.insert(enrollments).values({ studentId, classId, schoolYear: '2025-2026' });

    const rows = await db.select().from(enrollments).where(eq(enrollments.studentId, studentId));
    expect(rows.map((row) => row.schoolYear).sort()).toEqual(['2024-2025', '2025-2026']);
  });

  it('still refuses the same student, class and year twice', async () => {
    await db.insert(enrollments).values({ studentId, classId, schoolYear: '2025-2026' });

    const second = db.insert(enrollments).values({ studentId, classId, schoolYear: '2025-2026' });

    await expect(second).rejects.toSatisfy(isUniqueViolation);
  });

  it('lets an archived enrollment be replaced in the same year', async () => {
    const [first] = await db
      .insert(enrollments)
      .values({ studentId, classId, schoolYear: '2025-2026' })
      .returning();
    await db
      .update(enrollments)
      .set({ archivedAt: new Date() })
      .where(eq(enrollments.id, first!.id));

    const again = await db
      .insert(enrollments)
      .values({ studentId, classId, schoolYear: '2025-2026' })
      .returning();

    expect(again).toHaveLength(1);
  });
});

describe('schoolYearOf', () => {
  it('starts a year in August', () => {
    expect(schoolYearOf(new Date('2026-07-31T23:59:59Z'))).toBe('2025-2026');
    expect(schoolYearOf(new Date('2026-08-01T00:00:00Z'))).toBe('2026-2027');
  });

  it('keeps January to July in the year that began the August before', () => {
    expect(schoolYearOf(new Date('2026-01-15T09:00:00Z'))).toBe('2025-2026');
    expect(schoolYearOf(new Date('2025-12-31T12:00:00Z'))).toBe('2025-2026');
  });
});
