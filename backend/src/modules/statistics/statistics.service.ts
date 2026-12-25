import { and, asc, between, eq, inArray, sql } from 'drizzle-orm';
import { db } from '@/db';
import {
  classes,
  classFees,
  enrollments,
  isActiveEnrollment,
  payments,
  studentAttendances,
  students,
  teacherAttendances,
  teacherSchools,
  teachers,
} from '@/db/schema';
import { classesByTeacher } from '@/modules/classes/class-links';
import {
  chooseCurrency,
  currencyListOf,
  inCurrency,
  type CurrencyRef,
} from '@/modules/currencies/school-currency';
import { hasEarlierEnrollment } from '@/modules/fees/fee-audience';
import {
  FeesService,
  isFeePayment,
  money,
  paidInYear,
  statusOf,
} from '@/modules/fees/fees.service';
import { gradingScaleOf } from '@/modules/grading/grading.service';
import { yearPercentages } from '@/modules/grading/year-percentage';
import { schoolYearOf } from '@/shared/utils/school-year';

export type GenderCount = { male: number; female: number; total: number };

export type ClassEnrollment = GenderCount & { classId: string; name: string };
export type LevelEnrollment = GenderCount & { gradeLevel: string | null; classes: number };

export type EnrollmentStatistics = {
  schoolYear: string;
  totals: GenderCount;
  byLevel: LevelEnrollment[];
  byClass: ClassEnrollment[];
};

const empty = (): GenderCount => ({ male: 0, female: 0, total: 0 });

const add = (into: GenderCount, from: GenderCount): void => {
  into.male += from.male;
  into.female += from.female;
  into.total += from.total;
};

export type AttendanceCounts = {
  present: number;
  absent: number;
  late: number;
  excused: number;
  /** Every record of attendance: present, absent, late and excused. */
  total: number;
  /** (present + late) / total, in percent with one decimal; null when nothing was recorded. */
  presenceRate: number | null;
};

export type ClassAttendance = AttendanceCounts & {
  classId: string;
  name: string;
  gradeLevel: string | null;
};
export type MonthAttendance = AttendanceCounts & { month: string };

export type AttendanceStatistics = {
  schoolYear: string;
  /** The days the year is read over: 1 August to 31 July. */
  from: string;
  to: string;
  totals: AttendanceCounts;
  byClass: ClassAttendance[];
  byMonth: MonthAttendance[];
};

const noCounts = (): AttendanceCounts => ({
  present: 0,
  absent: 0,
  late: 0,
  excused: 0,
  total: 0,
  presenceRate: null,
});

/** Fills the total and the rate from the four counts. */
const closeCounts = (counts: AttendanceCounts): AttendanceCounts => {
  counts.total = counts.present + counts.absent + counts.late + counts.excused;
  counts.presenceRate =
    counts.total === 0
      ? null
      : Math.round(((counts.present + counts.late) / counts.total) * 1000) / 10;
  return counts;
};

/** The first and last day of a school year `2026-2027`: August to July, as everywhere. */
const yearBounds = (schoolYear: string) => {
  const first = Number(schoolYear.slice(0, 4));
  return { from: `${first}-08-01`, to: `${first + 1}-07-31` };
};

export type ResultCounts = {
  /** Students enrolled in the class that year. */
  students: number;
  /** Those graded in every course of every period of the year: the others have no result yet. */
  graded: number;
  passed: number;
  failed: number;
  /** Mean of the percentages of the year of the graded students, one decimal; null if none. */
  averagePercent: number | null;
  /** passed / graded, in percent with one decimal; null if none is graded. */
  passRate: number | null;
};

export type ClassResults = ResultCounts & { classId: string; name: string };
export type LevelResults = ResultCounts & { gradeLevel: string | null; classes: number };

export type ResultStatistics = {
  schoolYear: string;
  /** How the school reads results: the unit they are shown in, and the pass mark in percent. */
  scale: { display: 'percent' | 'out_of_20'; passPercent: number };
  totals: ResultCounts;
  byLevel: LevelResults[];
  byClass: ClassResults[];
};

/** What is added up to give a `ResultCounts`: the percentages are summed, not averaged yet. */
type ResultTally = { students: number; graded: number; passed: number; sumPercent: number };
const newTally = (): ResultTally => ({ students: 0, graded: 0, passed: 0, sumPercent: 0 });
const addTally = (into: ResultTally, from: ResultTally): void => {
  into.students += from.students;
  into.graded += from.graded;
  into.passed += from.passed;
  into.sumPercent += from.sumPercent;
};
const oneDecimal = (value: number) => Math.round(value * 10) / 10;
const countsOf = (tally: ResultTally): ResultCounts => ({
  students: tally.students,
  graded: tally.graded,
  passed: tally.passed,
  failed: tally.graded - tally.passed,
  averagePercent: tally.graded === 0 ? null : oneDecimal(tally.sumPercent / tally.graded),
  passRate: tally.graded === 0 ? null : oneDecimal((tally.passed / tally.graded) * 100),
});

export type TeacherGender = { male: number; female: number; total: number };
export type ContractType = 'permanent' | 'fixed_term' | 'part_time';

export type TeacherRow = {
  teacherId: string;
  name: string;
  gender: 'male' | 'female';
  contractType: ContractType | null;
  /** Hours a week in the contract; null when none is set. */
  weeklyHours: number | null;
  /** Classes the teacher is in the timetable of, or teaches a course of. */
  classes: number;
  attendance: AttendanceCounts;
};

export type TeacherStatistics = {
  schoolYear: string;
  from: string;
  to: string;
  totals: TeacherGender & {
    /** Hours a week of all the contracts added up; contracts without hours add nothing. */
    weeklyHours: number;
    /** Mean years of experience, one decimal; null without teachers. */
    averageExperience: number | null;
  };
  byContract: (TeacherGender & { contractType: ContractType | null })[];
  /** The attendance of all the teachers over the school year. */
  attendance: AttendanceCounts;
  teachers: TeacherRow[];
};

export type FeeCollection = {
  /** Students owing fees: those enrolled that year in a class with fee lines. */
  students: number;
  /** Students who paid all they owe, some of it, none of it. */
  paid: number;
  partial: number;
  unpaid: number;
  due: number;
  received: number;
  balance: number;
  /** received / due in percent, one decimal; null when nothing is due. */
  collectionRate: number | null;
};

export type ClassFees = FeeCollection & {
  classId: string;
  name: string;
  gradeLevel: string | null;
};

export type FeeStatistics = {
  schoolYear: string;
  /** The currency the collection is read in, as it is written. */
  currency: string;
  currencyId: string | null;
  /** The currencies the campus bills in: a collection is read for each. */
  currencies: CurrencyRef[];
  totals: FeeCollection;
  byClass: ClassFees[];
};

const noFees = (): FeeCollection => ({
  students: 0,
  paid: 0,
  partial: 0,
  unpaid: 0,
  due: 0,
  received: 0,
  balance: 0,
  collectionRate: null,
});

const closeFees = (fees: FeeCollection): FeeCollection => {
  fees.due = money(fees.due);
  fees.received = money(fees.received);
  fees.balance = money(fees.due - fees.received);
  fees.collectionRate = fees.due === 0 ? null : Math.round((fees.received / fees.due) * 1000) / 10;
  return fees;
};

export class StatisticsService {
  /**
   * How many students are enrolled in each class of a sub-school for a school year, by gender.
   * Every active (non-archived) enrollment counts, whatever its status, and a class nobody
   * joined shows zeros.
   */
  async enrollment(subSchoolId: string, year?: string): Promise<EnrollmentStatistics> {
    const schoolYear = year ?? schoolYearOf(new Date());

    const rows = await db
      .select({
        classId: classes.id,
        name: classes.name,
        gradeLevel: classes.gradeLevel,
        male: sql<number>`count(*) filter (where ${students.gender} = 'male')::int`,
        female: sql<number>`count(*) filter (where ${students.gender} = 'female')::int`,
      })
      .from(classes)
      .leftJoin(
        enrollments,
        and(
          eq(enrollments.classId, classes.id),
          eq(enrollments.schoolYear, schoolYear),
          isActiveEnrollment(),
        ),
      )
      .leftJoin(students, eq(students.id, enrollments.studentId))
      .where(eq(classes.subSchoolId, subSchoolId))
      .groupBy(classes.id, classes.name, classes.gradeLevel)
      .orderBy(asc(classes.gradeLevel), asc(classes.name));

    const totals = empty();
    const levels = new Map<string | null, LevelEnrollment>();
    const byClass: ClassEnrollment[] = [];

    for (const row of rows) {
      const count: GenderCount = {
        male: row.male,
        female: row.female,
        total: row.male + row.female,
      };
      byClass.push({ classId: row.classId, name: row.name, ...count });
      add(totals, count);

      const level = levels.get(row.gradeLevel) ?? {
        gradeLevel: row.gradeLevel,
        classes: 0,
        ...empty(),
      };
      level.classes += 1;
      add(level, count);
      levels.set(row.gradeLevel, level);
    }

    return { schoolYear, totals, byLevel: [...levels.values()], byClass };
  }

  /**
   * The attendance of the students of a sub-school over a school year, by class and by month. A
   * student counts in the class they were enrolled in that year, whatever class the record names:
   * it is optional on the record. Every record counts, those of a day and those of a course, as on
   * the attendance page; the rate is of records, not of days.
   */
  async attendance(subSchoolId: string, year?: string): Promise<AttendanceStatistics> {
    const schoolYear = year ?? schoolYearOf(new Date());
    const { from, to } = yearBounds(schoolYear);

    const inYear = and(
      eq(studentAttendances.subSchoolId, subSchoolId),
      between(studentAttendances.date, from, to),
    );
    const enrolledThatYear = and(
      eq(enrollments.studentId, studentAttendances.studentId),
      eq(enrollments.schoolYear, schoolYear),
      isActiveEnrollment(),
    );
    const counted = (status: 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED') =>
      sql<number>`count(${studentAttendances.id}) filter (where ${studentAttendances.status} = ${status})::int`;

    const [classRows, monthRows] = await Promise.all([
      db
        .select({
          classId: classes.id,
          name: classes.name,
          gradeLevel: classes.gradeLevel,
          present: counted('PRESENT'),
          absent: counted('ABSENT'),
          late: counted('LATE'),
          excused: counted('EXCUSED'),
        })
        .from(classes)
        .leftJoin(
          enrollments,
          and(
            eq(enrollments.classId, classes.id),
            eq(enrollments.schoolYear, schoolYear),
            isActiveEnrollment(),
          ),
        )
        .leftJoin(
          studentAttendances,
          and(
            eq(studentAttendances.studentId, enrollments.studentId),
            eq(studentAttendances.subSchoolId, subSchoolId),
            between(studentAttendances.date, from, to),
          ),
        )
        .where(eq(classes.subSchoolId, subSchoolId))
        .groupBy(classes.id, classes.name, classes.gradeLevel)
        .orderBy(asc(classes.gradeLevel), asc(classes.name)),
      db
        .select({
          month: sql<string>`to_char(${studentAttendances.date}, 'YYYY-MM')`,
          present: counted('PRESENT'),
          absent: counted('ABSENT'),
          late: counted('LATE'),
          excused: counted('EXCUSED'),
        })
        .from(studentAttendances)
        .innerJoin(enrollments, enrolledThatYear)
        .innerJoin(
          classes,
          and(eq(classes.id, enrollments.classId), eq(classes.subSchoolId, subSchoolId)),
        )
        .where(inYear)
        .groupBy(sql`to_char(${studentAttendances.date}, 'YYYY-MM')`)
        .orderBy(sql`to_char(${studentAttendances.date}, 'YYYY-MM')`),
    ]);

    const totals = noCounts();
    const byClass = classRows.map((row) => {
      const counts = closeCounts({ ...noCounts(), ...pick(row) });
      totals.present += counts.present;
      totals.absent += counts.absent;
      totals.late += counts.late;
      totals.excused += counts.excused;
      return { classId: row.classId, name: row.name, gradeLevel: row.gradeLevel, ...counts };
    });
    const byMonth = monthRows.map((row) => ({
      month: row.month,
      ...closeCounts({ ...noCounts(), ...pick(row) }),
    }));

    return { schoolYear, from, to, totals: closeCounts(totals), byClass, byMonth };
  }

  /**
   * How each class did over a school year: the students who have a result (graded in every course
   * of every period of the year, the rule of the documents), their average and how many reached
   * the pass mark of the school. A student without a complete year is counted among the enrolled
   * but not among the graded, so a partial result never moves the figures.
   */
  async results(subSchoolId: string, year?: string): Promise<ResultStatistics> {
    const schoolYear = year ?? schoolYearOf(new Date());
    const scale = await gradingScaleOf(subSchoolId);

    const classRows = await db
      .select({ id: classes.id, name: classes.name, gradeLevel: classes.gradeLevel })
      .from(classes)
      .where(eq(classes.subSchoolId, subSchoolId))
      .orderBy(asc(classes.gradeLevel), asc(classes.name));

    const enrolled = classRows.length
      ? await db
          .select({ classId: enrollments.classId, studentId: enrollments.studentId })
          .from(enrollments)
          .where(
            and(
              inArray(
                enrollments.classId,
                classRows.map((row) => row.id),
              ),
              eq(enrollments.schoolYear, schoolYear),
              isActiveEnrollment(),
            ),
          )
      : [];
    const studentsOf = new Map<string, string[]>();
    for (const row of enrolled) {
      studentsOf.set(row.classId, [...(studentsOf.get(row.classId) ?? []), row.studentId]);
    }

    const tallies = await Promise.all(
      classRows.map(async (klass): Promise<ResultTally> => {
        const ids = studentsOf.get(klass.id) ?? [];
        const tally = { ...newTally(), students: ids.length };
        if (ids.length === 0) return tally;
        const percents = await yearPercentages(
          subSchoolId,
          ids,
          klass.id,
          schoolYear,
          scale.weighted,
        );
        for (const percent of percents.values()) {
          if (percent === null) continue;
          tally.graded += 1;
          tally.sumPercent += percent;
          if (percent >= scale.passPercent) tally.passed += 1;
        }
        return tally;
      }),
    );

    const totals = newTally();
    const levels = new Map<string | null, { tally: ResultTally; classes: number }>();
    const byClass = classRows.map((klass, index) => {
      const tally = tallies[index]!;
      addTally(totals, tally);
      const level = levels.get(klass.gradeLevel) ?? { tally: newTally(), classes: 0 };
      addTally(level.tally, tally);
      level.classes += 1;
      levels.set(klass.gradeLevel, level);
      return { classId: klass.id, name: klass.name, ...countsOf(tally) };
    });

    return {
      schoolYear,
      scale: { display: scale.display, passPercent: scale.passPercent },
      totals: countsOf(totals),
      byLevel: [...levels].map(([gradeLevel, level]) => ({
        gradeLevel,
        classes: level.classes,
        ...countsOf(level.tally),
      })),
      byClass,
    };
  }

  /**
   * The teachers of a sub-school as they are today (the active ones, by gender and by contract),
   * with the attendance of each over a school year. The staff has no year of its own: only the
   * attendance follows the year asked for.
   */
  async teachers(subSchoolId: string, year?: string): Promise<TeacherStatistics> {
    const schoolYear = year ?? schoolYearOf(new Date());
    const { from, to } = yearBounds(schoolYear);

    const [staff, classesOf, attendanceRows] = await Promise.all([
      db
        .select({
          teacherId: teachers.id,
          firstName: teachers.firstName,
          lastName: teachers.lastName,
          gender: teachers.gender,
          experience: teachers.yearsOfExperience,
          contractType: teacherSchools.contractType,
          weeklyHours: teacherSchools.weeklyHours,
        })
        .from(teacherSchools)
        .innerJoin(teachers, eq(teachers.id, teacherSchools.teacherId))
        .where(and(eq(teacherSchools.subSchoolId, subSchoolId), eq(teacherSchools.isActive, true)))
        .orderBy(asc(teachers.lastName), asc(teachers.firstName)),
      classesByTeacher(subSchoolId),
      db
        .select({
          teacherId: teacherAttendances.teacherId,
          status: teacherAttendances.status,
          count: sql<number>`count(*)::int`,
        })
        .from(teacherAttendances)
        .where(
          and(
            eq(teacherAttendances.subSchoolId, subSchoolId),
            between(teacherAttendances.date, from, to),
          ),
        )
        .groupBy(teacherAttendances.teacherId, teacherAttendances.status),
    ]);

    const countsOf = new Map<string, AttendanceCounts>();
    for (const row of attendanceRows) {
      const counts = countsOf.get(row.teacherId) ?? noCounts();
      counts[row.status.toLowerCase() as 'present' | 'absent' | 'late' | 'excused'] += row.count;
      countsOf.set(row.teacherId, counts);
    }

    const everyone = noCounts();
    const contracts = new Map<ContractType | null, TeacherGender>();
    let weeklyHours = 0;
    let experience = 0;
    const rows = staff.map((member): TeacherRow => {
      const attendance = closeCounts(countsOf.get(member.teacherId) ?? noCounts());
      everyone.present += attendance.present;
      everyone.absent += attendance.absent;
      everyone.late += attendance.late;
      everyone.excused += attendance.excused;
      weeklyHours += member.weeklyHours ?? 0;
      experience += member.experience ?? 0;

      const contract = contracts.get(member.contractType) ?? { male: 0, female: 0, total: 0 };
      contract[member.gender] += 1;
      contract.total += 1;
      contracts.set(member.contractType, contract);

      return {
        teacherId: member.teacherId,
        name: `${member.lastName} ${member.firstName}`,
        gender: member.gender,
        contractType: member.contractType,
        weeklyHours: member.weeklyHours,
        classes: classesOf.get(member.teacherId)?.length ?? 0,
        attendance,
      };
    });

    const male = rows.filter((row) => row.gender === 'male').length;
    return {
      schoolYear,
      from,
      to,
      totals: {
        male,
        female: rows.length - male,
        total: rows.length,
        weeklyHours,
        averageExperience:
          rows.length === 0 ? null : Math.round((experience / rows.length) * 10) / 10,
      },
      byContract: [...contracts].map(([contractType, counts]) => ({ contractType, ...counts })),
      attendance: closeCounts(everyone),
      teachers: rows,
    };
  }

  /**
   * What each class owes in school fees for a school year, and what was received. A student owes
   * the fee lines of the class they were enrolled in that year: each monthly line for every month
   * of the year, each yearly line once. What they paid is counted the way the fees screen counts it.
   */
  async fees(subSchoolId: string, year?: string, currencyId?: string): Promise<FeeStatistics> {
    const schoolYear = year ?? schoolYearOf(new Date());
    const first = Number(schoolYear.slice(0, 4));

    // A collection is read in one currency: the one asked for, else the school's own. Amounts
    // of two currencies are never added up.
    const billed = await db
      .selectDistinct({ id: classFees.currencyId })
      .from(classFees)
      .where(eq(classFees.subSchoolId, subSchoolId));
    const currencies = await currencyListOf(
      billed.map((row) => row.id),
      subSchoolId,
    );
    const own = await chooseCurrency(currencyId, currencies, subSchoolId);
    const [months, lines, enrolled] = await Promise.all([
      new FeesService().monthsOf(subSchoolId, new Date(Date.UTC(first, 8, 1))),
      db
        .select({
          classId: classFees.classId,
          frequency: classFees.frequency,
          audience: classFees.audience,
          total: sql<string>`sum(${classFees.amount})`,
        })
        .from(classFees)
        .where(
          and(eq(classFees.subSchoolId, subSchoolId), inCurrency(classFees.currencyId, own.id)),
        )
        .groupBy(classFees.classId, classFees.frequency, classFees.audience),
      db
        .select({
          studentId: enrollments.studentId,
          classId: classes.id,
          name: classes.name,
          gradeLevel: classes.gradeLevel,
          // Back from an earlier year: asked the re-registration, not the registration.
          returning: sql<boolean>`${hasEarlierEnrollment}`,
        })
        .from(classes)
        .innerJoin(
          enrollments,
          and(
            eq(enrollments.classId, classes.id),
            eq(enrollments.schoolYear, schoolYear),
            isActiveEnrollment(),
          ),
        )
        .where(eq(classes.subSchoolId, subSchoolId)),
    ]);

    // What a class asks, by whom it is asked from: everyone, the new students, those coming back.
    const perAudience = new Map<string, Record<'ALL' | 'NEW' | 'RETURNING', number>>();
    for (const line of lines) {
      const amount = Number(line.total) * (line.frequency === 'MONTHLY' ? months.length : 1);
      const asked = perAudience.get(line.classId) ?? { ALL: 0, NEW: 0, RETURNING: 0 };
      asked[line.audience] += amount;
      perAudience.set(line.classId, asked);
    }

    const received = new Map<string, number>();
    if (enrolled.length > 0) {
      const rows = await db
        .select({ studentId: payments.studentId, total: sql<string>`sum(${payments.amount})` })
        .from(payments)
        .where(
          and(
            inArray(
              payments.studentId,
              enrolled.map((row) => row.studentId),
            ),
            isFeePayment,
            paidInYear(schoolYear),
            inCurrency(payments.currencyId, own.id),
          ),
        )
        .groupBy(payments.studentId);
      for (const row of rows) received.set(row.studentId, money(row.total));
    }

    const totals = noFees();
    const classesOf = new Map<string, ClassFees>();
    for (const row of enrolled) {
      const asked = perAudience.get(row.classId);
      const due = asked ? asked.ALL + (row.returning ? asked.RETURNING : asked.NEW) : 0;
      // A class without fee lines owes nothing: its students are not part of the collection.
      if (due === 0) continue;
      const paid = received.get(row.studentId) ?? 0;
      const status = statusOf(due, paid);

      const klass = classesOf.get(row.classId) ?? {
        classId: row.classId,
        name: row.name,
        gradeLevel: row.gradeLevel,
        ...noFees(),
      };
      for (const target of [klass, totals]) {
        target.students += 1;
        target[status] += 1;
        target.due += due;
        target.received += paid;
      }
      classesOf.set(row.classId, klass);
    }

    return {
      schoolYear,
      currency: own.symbol,
      currencyId: own.id,
      currencies,
      totals: closeFees(totals),
      byClass: [...classesOf.values()]
        .map((row) => ({ ...row, ...closeFees(row) }))
        .sort(
          (a, b) =>
            (a.gradeLevel ?? '').localeCompare(b.gradeLevel ?? '') || a.name.localeCompare(b.name),
        ),
    };
  }
}

const pick = (row: Pick<AttendanceCounts, 'present' | 'absent' | 'late' | 'excused'>) => ({
  present: row.present,
  absent: row.absent,
  late: row.late,
  excused: row.excused,
});
