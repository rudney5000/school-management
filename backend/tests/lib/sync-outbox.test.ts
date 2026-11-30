import { asc, eq, ne } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db';
import { exams, grades, studentAttendances, syncOutbox, syncSettings } from '@/db/schema';
import { StudentAttendanceService } from '@/modules/attendances/attendances.service';
import { ExamResultsService } from '@/modules/exams/exams.service';
import { GradesService } from '@/modules/grades/grades.service';
import {
  createAcademicPeriod,
  createAdminIn,
  createClass,
  createCourse,
  createStudent,
  createTenant,
} from '../setup/factories';

const gradesService = new GradesService();
const attendanceService = new StudentAttendanceService();

/** What a school's server has once its campus is imported (ADR-012). */
const turnOutboxOn = () => db.insert(syncSettings).values({ key: 'outbox', value: 'on' });

/** The changes of the data itself: the history written with them is checked apart. */
const outbox = () =>
  db
    .select()
    .from(syncOutbox)
    .where(ne(syncOutbox.tableName, 'data_history'))
    .orderBy(asc(syncOutbox.seq));

async function campus() {
  const tenant = await createTenant();
  const subSchoolId = tenant.subSchoolId;
  const { user } = await createAdminIn(subSchoolId);
  const student = await createStudent(subSchoolId);
  const klass = await createClass(subSchoolId);
  const course = await createCourse(subSchoolId);
  const period = await createAcademicPeriod(subSchoolId);
  const grade = {
    subSchoolId,
    studentId: student.id,
    courseId: course.id,
    classId: klass.id,
    academicPeriodId: period.id,
    gradeType: 'homework' as const,
    score: '14',
    maxScore: '20',
    coefficient: '1',
  };
  return { subSchoolId, user, student, klass, course, period, grade };
}

describe('sync outbox (ADR-012)', () => {
  let c: Awaited<ReturnType<typeof campus>>;

  beforeEach(async () => {
    c = await campus();
  });

  it('stays empty in the cloud, where versions still go up on every change', async () => {
    const created = await gradesService.create({
      ...c.grade,
      gradedBy: c.user.id,
      teacherId: null,
    });
    expect(created.version).toBe(1);

    const updated = await gradesService.update(
      created.id,
      c.subSchoolId,
      { score: '16' },
      { gradedBy: c.user.id, teacherId: undefined },
    );

    expect(updated.version).toBe(2);
    expect(await outbox()).toEqual([]);
  });

  it('records every way of writing a grade, in order, with the whole row', async () => {
    await turnOutboxOn();

    const created = await gradesService.create({
      ...c.grade,
      gradedBy: c.user.id,
      teacherId: null,
    });
    await gradesService.update(
      created.id,
      c.subSchoolId,
      { score: '16' },
      { gradedBy: c.user.id, teacherId: undefined },
    );
    // Entering the class's grades again corrects the grade: an update of it.
    await gradesService.bulkCreate(
      {
        courseId: c.course.id,
        classId: c.klass.id,
        academicPeriodId: c.period.id,
        gradeType: 'homework',
        maxScore: 20,
        coefficient: 1,
        results: [{ studentId: c.student.id, score: 18 }],
      },
      c.subSchoolId,
      c.user.id,
      null,
    );
    await gradesService.delete(created.id, c.subSchoolId);

    const entries = await outbox();
    expect(entries.map((e) => [e.rowId, e.op, e.version])).toEqual([
      [created.id, 'upsert', 1],
      [created.id, 'upsert', 2],
      [created.id, 'upsert', 3],
      [created.id, 'delete', 3],
    ]);
    expect(entries.every((e) => e.tableName === 'grades')).toBe(true);
    // The row as stored, under its column names, ready to be applied as is
    // (to_jsonb writes numbers as numbers).
    expect(entries[2].row).toMatchObject({
      id: created.id,
      sub_school_id: c.subSchoolId,
      score: 18,
      version: 3,
    });
    // A removed row goes with its last state.
    expect(entries[3].row).toMatchObject({ id: created.id, score: 18 });
  });

  it('queues the history of a change with the change itself', async () => {
    await turnOutboxOn();

    await gradesService.create({ ...c.grade, gradedBy: c.user.id, teacherId: null });

    // No order is needed: an entry of the history holds no reference to the row.
    expect((await db.select().from(syncOutbox)).map((e) => e.tableName).sort()).toEqual([
      'data_history',
      'grades',
    ]);
  });

  it("records the grades an exam's results write", async () => {
    await turnOutboxOn();
    const [exam] = await db
      .insert(exams)
      .values({
        title: 'Contrôle',
        courseId: c.course.id,
        classId: c.klass.id,
        subSchoolId: c.subSchoolId,
        academicPeriodId: c.period.id,
        examDate: new Date('2026-11-10'),
      })
      .returning();

    await new ExamResultsService().bulkUpsert(
      { examId: exam.id, results: [{ studentId: c.student.id, score: 15 }] },
      c.subSchoolId,
      c.user.id,
      'admin',
    );

    const entry = (await outbox()).find((e) => e.tableName === 'grades')!;
    expect(entry).toMatchObject({ tableName: 'grades', op: 'upsert', version: 1 });
    expect(entry.row).toMatchObject({ exam_id: exam.id, score: 15 });
  });

  it('records every way of writing an attendance', async () => {
    await turnOutboxOn();
    const base = { subSchoolId: c.subSchoolId, studentId: c.student.id, status: 'ABSENT' as const };

    const created = await attendanceService.create({ ...base, date: '2026-11-02' }, c.user.id);
    await attendanceService.update(
      created.id,
      c.subSchoolId,
      { status: 'EXCUSED' },
      { recordedBy: c.user.id, teacherId: undefined },
    );
    // A day's roll call, once for the day and once for a lesson.
    await attendanceService.bulkUpsert(
      {
        subSchoolId: c.subSchoolId,
        date: '2026-11-03',
        records: [
          { studentId: c.student.id, status: 'PRESENT' },
          { studentId: c.student.id, status: 'LATE', classId: c.klass.id, courseId: c.course.id },
        ],
      },
      c.user.id,
    );
    await attendanceService.delete(created.id, c.subSchoolId);

    expect((await outbox()).map((e) => [e.tableName, e.op, e.version])).toEqual([
      ['student_attendances', 'upsert', 1],
      ['student_attendances', 'upsert', 2],
      ['student_attendances', 'upsert', 1],
      ['student_attendances', 'upsert', 1],
      ['student_attendances', 'delete', 2],
    ]);
  });

  it('records nothing for a change that was rolled back', async () => {
    await turnOutboxOn();

    await expect(
      db.transaction(async (tx) => {
        await tx.insert(grades).values(c.grade);
        throw new Error('stopped before the end');
      }),
    ).rejects.toThrow('stopped before the end');

    expect(await outbox()).toEqual([]);
    expect(await db.select().from(grades)).toEqual([]);
  });

  it('numbers the entries in the order of the changes', async () => {
    await turnOutboxOn();
    for (const date of ['2026-11-04', '2026-11-05', '2026-11-06']) {
      await attendanceService.create(
        { subSchoolId: c.subSchoolId, studentId: c.student.id, status: 'PRESENT', date },
        c.user.id,
      );
    }

    const seqs = (await outbox()).map((e) => e.seq);
    expect(seqs).toEqual([...seqs].sort((a, b) => a - b));
    expect(new Set(seqs).size).toBe(3);
    const dates = (await outbox()).map((e) => (e.row as { date: string }).date);
    expect(dates).toEqual(['2026-11-04', '2026-11-05', '2026-11-06']);
    await db.delete(studentAttendances).where(eq(studentAttendances.studentId, c.student.id));
  });
});
