import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { classCourses, courses, enrollments, grades, studentAttendances } from '@/db/schema';
import { BulletinCollector } from '@/modules/documents/collectors/bulletin.collector';
import {
  classResults,
  classStatsOf,
  courseResult,
  rankAmong,
  termResult,
  type StudentGrade,
} from '@/modules/grading/report-card-stats';
import {
  createAcademicPeriod,
  createClass,
  createCourse,
  createEnrollment,
  createStudent,
  createTeacherIn,
  createTenant,
} from '../setup/factories';

const grade = (
  gradeType: string,
  score: number | null,
  max = 20,
  weight = 1,
  studentId = 's',
  courseId = 'c',
): StudentGrade => ({ studentId, courseId, gradeType, score, max, weight });

describe('the figures of a Congolese report card, out of 20', () => {
  it('splits the class work from the exam and averages the two', () => {
    expect(courseResult([grade('homework', 16), grade('exam', 18)])).toEqual({
      continuous: 16,
      composition: 18,
      average: 17,
    });
  });

  it('weighs the grades of the class work, and brings every grade to 20', () => {
    // 15/20 weighs 1, 9/10 weighs 3: (15 + 18 × 3) / 4 = 17.25.
    expect(courseResult([grade('homework', 15, 20, 1), grade('oral', 9, 10, 3)])).toMatchObject({
      continuous: 17.25,
      composition: null,
      average: 17.25,
    });
  });

  it('keeps the one that exists, and nothing for a course without a score', () => {
    expect(courseResult([grade('exam', 8)])).toEqual({
      continuous: null,
      composition: 8,
      average: 8,
    });
    expect(courseResult([grade('homework', null)])).toEqual({
      continuous: null,
      composition: null,
      average: null,
    });
  });

  it('adds up the term: points, coefficients and the average of those with a result', () => {
    expect(
      termResult([
        { average: 17, coefficient: 4 },
        { average: 11, coefficient: 2 },
        { average: null, coefficient: 3 },
      ]),
    ).toEqual({ points: 90, coefficient: 6, average: 15 });
    expect(termResult([{ average: null, coefficient: 2 }]).average).toBeNull();
  });

  it('ranks with equal results sharing a place, and summarises a class', () => {
    expect(rankAmong(12, [17, 12, 12, 8])).toEqual({ position: 2, of: 4 });
    expect(rankAmong(8, [17, 12, 12, 8])).toEqual({ position: 4, of: 4 });
    expect(classStatsOf([17, 11, 8])).toEqual({ size: 3, average: 12, min: 8, max: 17 });
    expect(classStatsOf([])).toBeNull();
  });

  it('groups the grades of a class by student and course', () => {
    const results = classResults([
      grade('homework', 10, 20, 1, 'a', 'math'),
      grade('exam', 14, 20, 1, 'a', 'math'),
      grade('exam', 6, 20, 1, 'b', 'math'),
    ]);
    expect(results.get('a')!.get('math')!.average).toBe(12);
    expect(results.get('b')!.get('math')!.average).toBe(6);
  });
});

describe('the bulletin read from the grades of a class', () => {
  it('carries the detail of each course, the term, the class and the days away', async () => {
    const tenant = await createTenant();
    const sub = tenant.subSchoolId;
    const klass = await createClass(sub);
    const period = await createAcademicPeriod(sub);
    const maths = await createCourse(sub);
    const { teacher } = await createTeacherIn(sub);
    await db.update(courses).set({ teacherId: teacher.id }).where(eq(courses.id, maths.id));
    await db
      .insert(classCourses)
      .values({ classId: klass.id, courseId: maths.id, coefficient: '4' });

    const [a, b, c] = [
      await createStudent(sub),
      await createStudent(sub),
      await createStudent(sub),
    ];
    for (const student of [a, b, c]) await createEnrollment(student.id, klass.id);
    const enter = (studentId: string, gradeType: 'homework' | 'exam', score: number) =>
      db.insert(grades).values({
        subSchoolId: sub,
        studentId,
        courseId: maths.id,
        classId: klass.id,
        academicPeriodId: period.id,
        gradeType,
        score: String(score),
        maxScore: '20',
      });
    // a: 16 and 18 → 17, b: 10 and 12 → 11, c: an exam only, 8.
    await enter(a.id, 'homework', 16);
    await enter(a.id, 'exam', 18);
    await enter(b.id, 'homework', 10);
    await enter(b.id, 'exam', 12);
    await enter(c.id, 'exam', 8);

    // Two lessons missed on one day count one day; a late is another count.
    await db.insert(studentAttendances).values([
      { subSchoolId: sub, studentId: a.id, courseId: null, date: '2026-10-05', status: 'ABSENT' },
      {
        subSchoolId: sub,
        studentId: a.id,
        courseId: maths.id,
        date: '2026-10-05',
        status: 'ABSENT',
      },
      { subSchoolId: sub, studentId: a.id, courseId: null, date: '2026-10-12', status: 'EXCUSED' },
      { subSchoolId: sub, studentId: a.id, courseId: null, date: '2026-10-19', status: 'LATE' },
      // Outside the term: not counted.
      { subSchoolId: sub, studentId: a.id, courseId: null, date: '2027-01-12', status: 'ABSENT' },
    ]);

    const collect = (studentId: string) =>
      new BulletinCollector().collect(
        { studentId, classId: klass.id, academicPeriodId: period.id },
        { subSchoolId: sub, preview: true },
      );

    const first = await collect(a.id);
    expect(first.rows).toHaveLength(1);
    expect(first.rows[0]).toMatchObject({
      coefficient: 4,
      teacher: `${teacher.lastName.toUpperCase()} ${teacher.firstName}`,
      continuous: 16,
      composition: 18,
      average: 17,
      points: 68,
      classAverage: 12,
      rank: { position: 1, of: 3 },
      // 85 % on the default scale: the mention of the school, not a word of ours.
      appreciation: 'La plus grande distinction',
    });
    expect(first.summary).toEqual({ points: 68, coefficient: 4, average: 17 });
    expect(first.classStats).toEqual({ size: 3, average: 12, min: 8, max: 17 });
    expect(first.attendance).toEqual({ absences: 2, lates: 1 });
    expect(first.class.size).toBe(3);

    // A class whose enrolments have ended still has a size to print: the students it graded.
    await db.delete(enrollments).where(eq(enrollments.classId, klass.id));
    expect((await collect(a.id)).class.size).toBe(3);
    expect(first.student).toMatchObject({
      lastName: a.lastName.toUpperCase(),
      firstName: a.firstName,
    });

    const last = await collect(c.id);
    expect(last.rows[0]).toMatchObject({
      continuous: null,
      composition: 8,
      average: 8,
      rank: { position: 3, of: 3 },
      // Under the pass mark: no mention.
      appreciation: null,
    });
    expect(last.attendance).toEqual({ absences: 0, lates: 0 });
  });
});
