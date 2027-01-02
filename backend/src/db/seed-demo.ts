import { and, asc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { db } from './index';
import {
  academicPeriods,
  announcementClasses,
  announcements,
  classCourses,
  classFees,
  classes,
  councilDecisions,
  countries,
  courses,
  currencies,
  enrollments,
  expenses,
  grades,
  payments,
  payrolls,
  studentAttendances,
  students,
  teacherAttendances,
  teacherSchools,
  teachers,
  users,
  workers,
} from './schema';
import { createIdentifiers } from '../modules/auth/user-identifiers.service';
import { schoolYearOf } from '../shared/utils/school-year';

/**
 * What the demo school has on top of the basic seed: a full school year (the one of today), with
 * its classes filled, its teachers, attendance, grades of the closed terms, fees, payments, the
 * cash, the payroll, notices and the decisions of the class council.
 *
 * It follows the date it runs on, so that the statistics, the fees and the promotion always have a
 * current year to show. Everything is deterministic, and written only where it is not already
 * there: running the seed again changes nothing.
 */

type Gender = 'male' | 'female';
type Regime = 'day' | 'boarding' | 'half_boarding';

interface DemoStudent {
  first: string;
  last: string;
  gender: Gender;
  /** Which class of the seed: 0 = 1ère A, 1 = 1ère B, 2 = 2ème A, 3 = 3ème A. */
  klass: 0 | 1 | 2 | 3;
  place: string;
  regime: Regime;
  assigned: boolean;
  nationality?: string;
}

const DEMO_STUDENTS: DemoStudent[] = [
  {
    first: 'Amani',
    last: 'Tshibanda',
    gender: 'male',
    klass: 0,
    place: 'Kinshasa',
    regime: 'day',
    assigned: false,
  },
  {
    first: 'Bénédicte',
    last: 'Mutombo',
    gender: 'female',
    klass: 0,
    place: 'Kinshasa',
    regime: 'day',
    assigned: false,
  },
  {
    first: 'Christian',
    last: 'Ngoy',
    gender: 'male',
    klass: 0,
    place: 'Lubumbashi',
    regime: 'boarding',
    assigned: false,
  },
  {
    first: 'Divine',
    last: 'Kalala',
    gender: 'female',
    klass: 0,
    place: 'Kinshasa',
    regime: 'day',
    assigned: true,
  },
  {
    first: 'Emmanuel',
    last: 'Bokolo',
    gender: 'male',
    klass: 0,
    place: 'Mbandaka',
    regime: 'half_boarding',
    assigned: false,
  },
  {
    first: 'Florence',
    last: 'Mwamba',
    gender: 'female',
    klass: 0,
    place: 'Kinshasa',
    regime: 'day',
    assigned: false,
  },
  {
    first: 'Gaston',
    last: 'Lumbala',
    gender: 'male',
    klass: 1,
    place: 'Matadi',
    regime: 'day',
    assigned: false,
  },
  {
    first: 'Hélène',
    last: 'Kabongo',
    gender: 'female',
    klass: 1,
    place: 'Kinshasa',
    regime: 'day',
    assigned: false,
  },
  {
    first: 'Isaac',
    last: 'Mukendi',
    gender: 'male',
    klass: 1,
    place: 'Kananga',
    regime: 'boarding',
    assigned: true,
  },
  {
    first: 'Jolie',
    last: 'Nsimba',
    gender: 'female',
    klass: 1,
    place: 'Kinshasa',
    regime: 'day',
    assigned: false,
  },
  {
    first: 'Kevin',
    last: 'Tumba',
    gender: 'male',
    klass: 1,
    place: 'Kinshasa',
    regime: 'day',
    assigned: false,
  },
  {
    first: 'Lydie',
    last: 'Mbuyi',
    gender: 'female',
    klass: 1,
    place: 'Mbuji-Mayi',
    regime: 'half_boarding',
    assigned: false,
  },
  {
    first: 'Médard',
    last: 'Kasongo',
    gender: 'male',
    klass: 2,
    place: 'Kinshasa',
    regime: 'day',
    assigned: false,
  },
  {
    first: 'Nadège',
    last: 'Ilunga',
    gender: 'female',
    klass: 2,
    place: 'Goma',
    regime: 'day',
    assigned: false,
  },
  {
    first: 'Olivier',
    last: 'Mpia',
    gender: 'male',
    klass: 2,
    place: 'Kinshasa',
    regime: 'day',
    assigned: true,
  },
  {
    first: 'Prisca',
    last: 'Lukusa',
    gender: 'female',
    klass: 2,
    place: 'Kisangani',
    regime: 'boarding',
    assigned: false,
  },
  {
    first: 'Rodrigue',
    last: 'Kitenge',
    gender: 'male',
    klass: 2,
    place: 'Kinshasa',
    regime: 'day',
    assigned: false,
  },
  {
    first: 'Sarah',
    last: 'Makiese',
    gender: 'female',
    klass: 2,
    place: 'Kinshasa',
    regime: 'day',
    assigned: false,
    nationality: 'Angolaise',
  },
  {
    first: 'Trésor',
    last: 'Bilonda',
    gender: 'male',
    klass: 3,
    place: 'Lubumbashi',
    regime: 'day',
    assigned: false,
  },
  {
    first: 'Ursule',
    last: 'Kapinga',
    gender: 'female',
    klass: 3,
    place: 'Kinshasa',
    regime: 'day',
    assigned: false,
  },
  {
    first: 'Victor',
    last: 'Mayala',
    gender: 'male',
    klass: 3,
    place: 'Kinshasa',
    regime: 'half_boarding',
    assigned: true,
  },
  {
    first: 'Winnie',
    last: 'Nzuzi',
    gender: 'female',
    klass: 3,
    place: 'Matadi',
    regime: 'day',
    assigned: false,
  },
  {
    first: 'Yannick',
    last: 'Tshimanga',
    gender: 'male',
    klass: 3,
    place: 'Kinshasa',
    regime: 'day',
    assigned: false,
  },
];

interface DemoTeacher {
  first: string;
  last: string;
  gender: Gender;
  birth: string;
  phone: string;
  contract: 'permanent' | 'fixed_term' | 'part_time';
  salary: string;
  hours: number;
  years: number;
  specialization: string;
  qualification: string;
  /** The subjects this teacher has in every class, by the name of the course. */
  subjects: string[];
}

const DEMO_TEACHERS: DemoTeacher[] = [
  {
    first: 'Patrick',
    last: 'Kasongo',
    gender: 'male',
    birth: '1981-06-12',
    phone: '+243 81 555 0101',
    contract: 'permanent',
    salary: '400000',
    hours: 20,
    years: 14,
    specialization: 'Lettres modernes',
    qualification: 'Licence en Lettres',
    subjects: ['Français'],
  },
  {
    first: 'Béatrice',
    last: 'Ilunga',
    gender: 'female',
    birth: '1988-11-03',
    phone: '+243 81 555 0102',
    contract: 'permanent',
    salary: '400000',
    hours: 22,
    years: 9,
    specialization: 'Sciences',
    qualification: 'Licence en Chimie-Biologie',
    subjects: ['Physique-Chimie', 'Biologie'],
  },
  {
    first: 'Joël',
    last: 'Mbuyi',
    gender: 'male',
    birth: '1992-02-21',
    phone: '+243 81 555 0103',
    contract: 'fixed_term',
    salary: '320000',
    hours: 16,
    years: 4,
    specialization: 'Histoire',
    qualification: 'Graduat en Histoire-Géographie',
    subjects: ['Histoire-Géographie', 'Éducation Civique'],
  },
  {
    first: 'Grâce',
    last: 'Lukusa',
    gender: 'female',
    birth: '1995-08-30',
    phone: '+243 81 555 0104',
    contract: 'part_time',
    salary: '200000',
    hours: 10,
    years: 2,
    specialization: 'Langues et informatique',
    qualification: 'Licence en Anglais',
    subjects: ['Anglais', 'Informatique'],
  },
];

/** The weight of each subject in the average of a class. */
const COEFFICIENTS: Record<string, string> = {
  Mathématiques: '4',
  Français: '4',
  'Physique-Chimie': '3',
  Biologie: '2',
  'Histoire-Géographie': '2',
  Anglais: '2',
  'Éducation Civique': '1',
  Informatique: '1',
};

/** What a month of school fees costs in each class, in Congolese francs. */
const MONTHLY_FEE = ['140000', '140000', '150000', '160000'];
const REGISTRATION_FEE = '100000';

const DRC_CURRENCY = 'CDF';

/** A small generator that always gives the same numbers for the same text. */
function generator(text: string): () => number {
  let h = 1779033703 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const day = (date: Date) => date.toISOString().slice(0, 10);
const monthOf = (date: Date) => date.toISOString().slice(0, 7);
const utc = (year: number, month: number, dayOfMonth: number) =>
  new Date(Date.UTC(year, month - 1, dayOfMonth));

function addMonths(key: string, count: number): string {
  const [year, month] = key.split('-').map(Number) as [number, number];
  const index = year * 12 + (month - 1) + count;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** The days of school between two dates: no Saturday, no Sunday, nothing after `until`. */
function schoolDays(from: Date, to: Date, until: Date): string[] {
  const days: string[] = [];
  const last = to < until ? to : until;
  for (let cursor = new Date(from); cursor <= last; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
    const weekday = cursor.getUTCDay();
    if (weekday !== 0 && weekday !== 6) days.push(day(cursor));
  }
  return days;
}

async function insertInChunks<T>(rows: T[], insert: (chunk: T[]) => Promise<unknown>) {
  for (let i = 0; i < rows.length; i += 500) await insert(rows.slice(i, i + 500));
}

interface SeedDemoInput {
  schoolId: string;
  subSchoolId: string;
  hashedPassword: string;
}

export async function seedDemo({ subSchoolId, hashedPassword }: SeedDemoInput) {
  const now = new Date();
  const year = schoolYearOf(now);
  const first = Number(year.slice(0, 4));
  const previousYear = `${first - 1}-${first}`;

  const [director] = await db
    .select()
    .from(users)
    .where(eq(users.email, 'directeur@saintjoseph.cd'));
  const [treasurer] = await db
    .select()
    .from(users)
    .where(eq(users.email, 'tresorier@saintjoseph.cd'));
  const [cdf] = await db.select().from(currencies).where(eq(currencies.code, DRC_CURRENCY));
  const currencyId = cdf?.id ?? null;

  // ── Classes: the cycle and the series the school system asks for ─────────────────────────────
  const schoolClasses = await db
    .select()
    .from(classes)
    .where(eq(classes.subSchoolId, subSchoolId))
    .orderBy(asc(classes.createdAt), asc(classes.name));
  const byName = (name: string) => schoolClasses.find((c) => c.name === name);
  const ordered = [
    byName('1ère Année Secondaire A'),
    byName('1ère Année Secondaire B'),
    byName('2ème Année Secondaire A'),
    byName('3ème Année Secondaire A'),
  ];
  if (ordered.some((c) => !c)) {
    console.log('⚠ Classes of the seed missing, skip the demo year');
    return;
  }
  const demoClasses = ordered as NonNullable<(typeof ordered)[number]>[];

  const lower = [
    'lower_secondary',
    'lower_secondary',
    'lower_secondary',
    'upper_secondary',
  ] as const;
  for (const [index, klass] of demoClasses.entries()) {
    await db
      .update(classes)
      .set({
        cycle: klass.cycle ?? lower[index],
        series: klass.series ?? (index === 3 ? 'Biologie-Chimie' : null),
        capacity: 40,
      })
      .where(eq(classes.id, klass.id));
  }
  console.log('✓ Demo: cycle and series of the classes');

  // The currency of a school is the one of its country: without it, no fee line would be read.
  for (const [code, currency] of [
    ['COD', 'CDF'],
    ['COG', 'XAF'],
    ['CAF', 'XAF'],
  ] as const) {
    const [row] = await db.select().from(currencies).where(eq(currencies.code, currency));
    if (row) {
      await db
        .update(countries)
        .set({ currencyId: row.id })
        .where(and(eq(countries.code, code), isNull(countries.currencyId)));
    }
  }

  // ── Terms of the school year of today ────────────────────────────────────────────────────────
  const termDates = [
    { name: 'Trimestre 1', start: utc(first, 9, 1), end: utc(first, 12, 20) },
    { name: 'Trimestre 2', start: utc(first + 1, 1, 5), end: utc(first + 1, 3, 31) },
    { name: 'Trimestre 3', start: utc(first + 1, 4, 6), end: utc(first + 1, 6, 30) },
  ];
  const existingPeriods = await db
    .select()
    .from(academicPeriods)
    .where(eq(academicPeriods.subSchoolId, subSchoolId));
  const ofYear = existingPeriods.filter((p) => schoolYearOf(p.startDate) === year);
  const newTerms = ofYear.length === 0;
  if (newTerms) {
    const started = termDates.filter((t) => t.start <= now);
    const currentName = (started.at(-1) ?? termDates[0]!).name;
    await db
      .update(academicPeriods)
      .set({ isCurrent: false })
      .where(eq(academicPeriods.subSchoolId, subSchoolId));
    await db.insert(academicPeriods).values(
      termDates.map((t) => ({
        subSchoolId,
        name: t.name,
        type: 'trimester',
        startDate: t.start,
        endDate: t.end,
        isCurrent: t.name === currentName,
      })),
    );
    console.log(`✓ Demo: the three terms of ${year}`);
  }
  const terms = (
    await db.select().from(academicPeriods).where(eq(academicPeriods.subSchoolId, subSchoolId))
  )
    .filter((p) => schoolYearOf(p.startDate) === year)
    .sort((a, b) => a.startDate.getTime() - b.startDate.getTime());

  // The year before, complete and closed: its results and its promotion have something to show.
  const allPeriods = await db
    .select()
    .from(academicPeriods)
    .where(eq(academicPeriods.subSchoolId, subSchoolId));
  if (!allPeriods.some((p) => schoolYearOf(p.startDate) === previousYear)) {
    await db.insert(academicPeriods).values(
      termDates.map((t) => ({
        subSchoolId,
        name: t.name,
        type: 'trimester',
        startDate: new Date(
          Date.UTC(t.start.getUTCFullYear() - 1, t.start.getUTCMonth(), t.start.getUTCDate()),
        ),
        endDate: new Date(
          Date.UTC(t.end.getUTCFullYear() - 1, t.end.getUTCMonth(), t.end.getUTCDate()),
        ),
        isCurrent: false,
      })),
    );
    console.log(`✓ Demo: the three terms of ${previousYear}`);
  }
  const previousTerms = (
    await db.select().from(academicPeriods).where(eq(academicPeriods.subSchoolId, subSchoolId))
  )
    .filter((p) => schoolYearOf(p.startDate) === previousYear)
    .sort((a, b) => a.startDate.getTime() - b.startDate.getTime());

  // ── Teachers ─────────────────────────────────────────────────────────────────────────────────
  const teacherIds = new Map<string, string>();
  for (const t of DEMO_TEACHERS) {
    const email = `${t.first}.${t.last}@saintjoseph.cd`
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    let [teacher] = await db.select().from(teachers).where(eq(teachers.email, email));
    if (!teacher) {
      [teacher] = await db
        .insert(teachers)
        .values({
          firstName: t.first,
          lastName: t.last,
          email,
          phone: t.phone,
          address: 'Kinshasa, RDC',
          gender: t.gender,
          dateOfBirth: t.birth,
          enrollmentDate: `${first - t.years}-09-01`,
          yearsOfExperience: t.years,
          maritalStatus: 'married',
          hasChildren: t.years > 3,
          childrenCount: t.years > 3 ? 2 : 0,
        })
        .returning();
      const [account] = await db
        .insert(users)
        .values({ email, password: hashedPassword, role: 'teacher', teacherId: teacher!.id })
        .returning();
      await createIdentifiers(account!.id, { email, phone: t.phone });
      console.log(`✓ Demo: teacher ${email}`);
    }
    const [assignment] = await db
      .select({ id: teacherSchools.id })
      .from(teacherSchools)
      .where(
        and(eq(teacherSchools.teacherId, teacher!.id), eq(teacherSchools.subSchoolId, subSchoolId)),
      );
    if (!assignment) {
      await db.insert(teacherSchools).values({
        teacherId: teacher!.id,
        subSchoolId,
        hireDate: `${first - Math.min(t.years, 6)}-09-01`,
        contractType: t.contract,
        contractEndDate: t.contract === 'fixed_term' ? `${first + 1}-07-31` : null,
        salary: t.salary,
        weeklyHours: t.hours,
        subjectsTaught: t.subjects.join(', '),
        specialization: t.specialization,
        qualification: t.qualification,
        isActive: true,
      });
    }
    for (const subject of t.subjects) teacherIds.set(subject, teacher!.id);
  }

  // Jean Muamba, the teacher of the basic seed, has no contract on record.
  const [jean] = await db
    .select()
    .from(teachers)
    .where(eq(teachers.email, 'jean.muamba@saintjoseph.cd'));
  if (jean) {
    await db
      .update(teacherSchools)
      .set({
        contractType: 'permanent',
        salary: '420000',
        weeklyHours: 22,
        subjectsTaught: 'Mathématiques, Informatique',
      })
      .where(
        and(
          eq(teacherSchools.teacherId, jean.id),
          eq(teacherSchools.subSchoolId, subSchoolId),
          isNull(teacherSchools.contractType),
        ),
      );
    await db.update(teachers).set({ yearsOfExperience: 12 }).where(eq(teachers.id, jean.id));
    teacherIds.set('Mathématiques', jean.id);
  }

  // ── Subjects of each class: a coefficient, and who teaches them ──────────────────────────────
  const schoolCourses = await db.select().from(courses).where(eq(courses.subSchoolId, subSchoolId));
  await db
    .insert(classCourses)
    .values(
      demoClasses.flatMap((klass) =>
        schoolCourses.map((course) => ({ classId: klass.id, courseId: course.id })),
      ),
    )
    .onConflictDoNothing();
  for (const [index, klass] of demoClasses.entries()) {
    for (const course of schoolCourses) {
      // In the second class of the first year, English is given by the teacher of French.
      const teacherId =
        index === 1 && course.name === 'Anglais'
          ? teacherIds.get('Français')
          : teacherIds.get(course.name);
      await db
        .update(classCourses)
        .set({
          coefficient: COEFFICIENTS[course.name] ?? '1',
          ...(teacherId ? { teacherId } : {}),
        })
        .where(
          and(
            eq(classCourses.classId, klass.id),
            eq(classCourses.courseId, course.id),
            isNull(classCourses.coefficient),
          ),
        );
    }
  }
  console.log('✓ Demo: subjects, coefficients and teachers of the classes');

  // ── Students: matricule, civil fields, and a class in the year ───────────────────────────────
  const existing = await db
    .select()
    .from(students)
    .where(and(eq(students.subSchoolId, subSchoolId), isNull(students.deletedAt)))
    .orderBy(asc(students.createdAt), asc(students.lastName));
  const yearShort = String(first).slice(2);
  let serial = 0;
  const matriculeOf = (n: number) => `GSJ-${yearShort}-${String(n).padStart(4, '0')}`;
  for (const student of existing) {
    serial += 1;
    await db
      .update(students)
      .set({
        matricule: student.matricule ?? matriculeOf(serial),
        nationality: student.nationality ?? 'Congolaise',
        regime: student.regime ?? 'day',
        stateAssigned: student.stateAssigned ?? false,
        birthPlace: student.birthPlace ?? 'Kinshasa',
      })
      .where(eq(students.id, student.id));
  }

  // The students of the basic seed that no class has yet are spread over the classes.
  const enrolledNow = new Set(
    (
      await db
        .select({ studentId: enrollments.studentId })
        .from(enrollments)
        .where(and(eq(enrollments.schoolYear, year), isNull(enrollments.archivedAt)))
    ).map((row) => row.studentId),
  );
  let spread = 0;
  for (const student of existing) {
    if (enrolledNow.has(student.id)) continue;
    const klass = demoClasses[spread % demoClasses.length]!;
    spread += 1;
    await db
      .insert(enrollments)
      .values({
        studentId: student.id,
        classId: klass.id,
        schoolYear: year,
        status: 'complete',
        enrollmentDate: utc(first, 9, 1),
      })
      .onConflictDoNothing();
    enrolledNow.add(student.id);
  }

  const birthYearOf = [first - 12, first - 12, first - 13, first - 14];
  let created = 0;
  for (const [index, demo] of DEMO_STUDENTS.entries()) {
    const matricule = matriculeOf(100 + index + 1);
    const [found] = await db
      .select({ id: students.id })
      .from(students)
      .where(and(eq(students.subSchoolId, subSchoolId), eq(students.matricule, matricule)));
    if (found) continue;
    const random = generator(`student-${index}`);
    const month = 1 + Math.floor(random() * 12);
    const dayOfMonth = 1 + Math.floor(random() * 27);
    const [student] = await db
      .insert(students)
      .values({
        firstName: demo.first,
        lastName: demo.last,
        gender: demo.gender,
        dateOfBirth: day(utc(birthYearOf[demo.klass]!, month, dayOfMonth)),
        birthPlace: demo.place,
        matricule,
        nationality: demo.nationality ?? 'Congolaise',
        regime: demo.regime,
        stateAssigned: demo.assigned,
        address: 'Kinshasa, Gombe',
        enrollmentDate: day(utc(first, 9, 1)),
        subSchoolId,
      })
      .returning();
    await db.insert(enrollments).values({
      studentId: student!.id,
      classId: demoClasses[demo.klass]!.id,
      schoolYear: year,
      status: 'complete',
      enrollmentDate: utc(first, 9, 1),
    });
    created += 1;
  }
  if (created > 0) console.log(`✓ Demo: ${created} students enrolled in ${year}`);

  // What the year before was: the classes one level down, and two students who repeated.
  const current = await db
    .select({
      studentId: enrollments.studentId,
      classId: enrollments.classId,
      lastName: students.lastName,
    })
    .from(enrollments)
    .innerJoin(students, eq(students.id, enrollments.studentId))
    .where(
      and(
        eq(enrollments.schoolYear, year),
        isNull(enrollments.archivedAt),
        eq(students.subSchoolId, subSchoolId),
      ),
    )
    .orderBy(asc(students.lastName));
  const below = new Map<string, string>([
    [demoClasses[2]!.id, demoClasses[0]!.id],
    [demoClasses[3]!.id, demoClasses[2]!.id],
  ]);
  const history = [];
  for (const row of current) {
    const previousClass = below.get(row.classId);
    if (previousClass) {
      history.push({
        studentId: row.studentId,
        classId: previousClass,
        schoolYear: previousYear,
        status: 'complete' as const,
        outcome: 'promoted' as const,
        enrollmentDate: utc(first - 1, 9, 1),
      });
    }
  }
  // Two students of the second class of the first year came back to it after a year of repeating.
  for (const row of current.filter((r) => r.classId === demoClasses[1]!.id).slice(0, 2)) {
    history.push({
      studentId: row.studentId,
      classId: row.classId,
      schoolYear: previousYear,
      status: 'complete' as const,
      outcome: 'repeated' as const,
      enrollmentDate: utc(first - 1, 9, 1),
    });
  }
  if (history.length > 0) {
    await db.insert(enrollments).values(history).onConflictDoNothing();
  }
  console.log(`✓ Demo: ${history.length} enrollments of ${previousYear}`);

  const roster = new Map<string, string[]>();
  for (const row of current) {
    roster.set(row.classId, [...(roster.get(row.classId) ?? []), row.studentId]);
  }
  const everyStudent = current.map((row) => row.studentId);
  const previousRoster = new Map<string, string[]>();
  for (const row of history) {
    previousRoster.set(row.classId, [...(previousRoster.get(row.classId) ?? []), row.studentId]);
  }
  const previousStudents = history.map((row) => row.studentId);

  // ── Attendance of students and teachers, over the days of school so far ──────────────────────
  const days = terms.flatMap((term) => schoolDays(term.startDate, term.endDate, now));
  if (days.length > 0) {
    const [known] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(studentAttendances)
      .where(
        and(
          eq(studentAttendances.subSchoolId, subSchoolId),
          sql`${studentAttendances.date} >= ${`${first}-08-01`}`,
        ),
      );
    if ((known?.count ?? 0) < 200) {
      const studentRows = everyStudent.flatMap((studentId) => {
        const random = generator(`attendance-${studentId}`);
        // Some students miss more than others.
        const absence = 0.02 + random() * 0.08;
        return days.map((date) => {
          const roll = random();
          const status =
            roll < absence
              ? ('ABSENT' as const)
              : roll < absence + 0.03
                ? ('LATE' as const)
                : roll < absence + 0.05
                  ? ('EXCUSED' as const)
                  : ('PRESENT' as const);
          return {
            subSchoolId,
            studentId,
            date,
            status,
            reason: status === 'EXCUSED' ? 'Maladie' : null,
            recordedBy: director?.id ?? null,
          };
        });
      });
      await insertInChunks(studentRows, (chunk) =>
        db.insert(studentAttendances).values(chunk).onConflictDoNothing(),
      );
      console.log(`✓ Demo: ${studentRows.length} attendances of students`);

      const everyTeacher = [...new Set([...teacherIds.values()])];
      const teacherRows = everyTeacher.flatMap((teacherId) => {
        const random = generator(`teacher-${teacherId}`);
        return days.map((date) => {
          const roll = random();
          const status =
            roll < 0.04
              ? ('ABSENT' as const)
              : roll < 0.08
                ? ('LATE' as const)
                : roll < 0.1
                  ? ('EXCUSED' as const)
                  : ('PRESENT' as const);
          return { subSchoolId, teacherId, date, status, reason: null as string | null };
        });
      });
      await insertInChunks(teacherRows, (chunk) =>
        db.insert(teacherAttendances).values(chunk).onConflictDoNothing(),
      );
      console.log(`✓ Demo: ${teacherRows.length} attendances of teachers`);
    }
  }

  // ── Grades of the terms that began, and the council of the terms that are over ───────────────
  const courseIdsByClass = new Map<string, { id: string; name: string }[]>();
  for (const klass of demoClasses) courseIdsByClass.set(klass.id, schoolCourses);
  const yearsToGrade = [
    { terms: previousTerms, roster: previousRoster, students: previousStudents },
    { terms, roster, students: everyStudent },
  ];
  for (const { terms: yearTerms, roster: yearRoster, students: yearStudents } of yearsToGrade) {
    for (const term of yearTerms.filter((t) => t.startDate <= now)) {
      const [already] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(grades)
        .where(and(eq(grades.academicPeriodId, term.id), inArray(grades.studentId, yearStudents)));
      if ((already?.count ?? 0) > 0) continue;

      const over = term.endDate < now;
      const totals = new Map<string, { score: number; weight: number }>();
      const rows = [];
      for (const klass of demoClasses) {
        const subjects = courseIdsByClass.get(klass.id) ?? [];
        for (const studentId of yearRoster.get(klass.id) ?? []) {
          const random = generator(`grades-${term.id}-${studentId}`);
          // A level for the student, and what each subject adds or takes off.
          const level = 8 + random() * 9;
          for (const course of subjects) {
            const score = Math.max(
              3,
              Math.min(20, Math.round((level + (random() - 0.5) * 7) * 2) / 2),
            );
            const coefficient = Number(COEFFICIENTS[course.name] ?? 1);
            rows.push({
              studentId,
              courseId: course.id,
              classId: klass.id,
              academicPeriodId: term.id,
              subSchoolId,
              gradeType: 'exam' as const,
              score: score.toFixed(2),
              maxScore: '20',
              coefficient: String(coefficient),
              teacherId: teacherIds.get(course.name) ?? null,
              gradedBy: director?.id ?? null,
              gradedAt: new Date(Math.min(term.endDate.getTime(), now.getTime())),
            });
            const total = totals.get(studentId) ?? { score: 0, weight: 0 };
            totals.set(studentId, {
              score: total.score + (score / 20) * coefficient,
              weight: total.weight + coefficient,
            });
          }
        }
      }
      await insertInChunks(rows, (chunk) => db.insert(grades).values(chunk).onConflictDoNothing());
      console.log(`✓ Demo: ${rows.length} grades for ${term.name}`);

      if (over) {
        const decisions = yearStudents.map((studentId) => {
          const total = totals.get(studentId);
          const percent = total && total.weight > 0 ? (total.score / total.weight) * 100 : 0;
          const random = generator(`council-${term.id}-${studentId}`);
          return {
            subSchoolId,
            studentId,
            academicPeriodId: term.id,
            decision: percent >= 50 ? 'Admis(e)' : 'Ajourné(e)',
            distinction:
              percent >= 75
                ? "Tableau d'honneur + Félicitations"
                : percent >= 65
                  ? "Tableau d'honneur"
                  : null,
            remark:
              percent >= 75
                ? 'Excellent trimestre, à poursuivre.'
                : percent >= 50
                  ? 'Résultats satisfaisants.'
                  : 'Doit redoubler d’efforts au prochain trimestre.',
            warnings: random() < 0.08 ? 1 : 0,
            reprimands: random() < 0.04 ? 1 : 0,
            exclusionDays: 0,
            decidedBy: director?.id ?? null,
            decidedAt: new Date(term.endDate.getTime() + 3 * 24 * 3600 * 1000),
          };
        });
        await insertInChunks(decisions, (chunk) =>
          db.insert(councilDecisions).values(chunk).onConflictDoNothing(),
        );
        await db
          .update(academicPeriods)
          .set({ closedAt: term.endDate, closedBy: director?.id ?? null })
          .where(and(eq(academicPeriods.id, term.id), isNull(academicPeriods.closedAt)));
        console.log(`✓ Demo: council decisions and closing of ${term.name}`);
      }
    }
  }

  // ── Fees asked from each class, and what the parents paid ────────────────────────────────────
  for (const [index, klass] of demoClasses.entries()) {
    const [line] = await db
      .select({ id: classFees.id })
      .from(classFees)
      .where(eq(classFees.classId, klass.id));
    if (line) continue;
    await db.insert(classFees).values([
      {
        subSchoolId,
        classId: klass.id,
        label: 'Frais scolaires',
        frequency: 'MONTHLY' as const,
        audience: 'ALL' as const,
        amount: MONTHLY_FEE[index]!,
        currencyId,
      },
      {
        subSchoolId,
        classId: klass.id,
        label: "Frais d'inscription",
        frequency: 'YEARLY' as const,
        audience: 'ALL' as const,
        amount: REGISTRATION_FEE,
        currencyId,
      },
    ]);
  }
  console.log('✓ Demo: fee lines of the classes');

  const [paid] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(payments)
    .where(inArray(payments.studentId, everyStudent));
  if ((paid?.count ?? 0) === 0) {
    const months: string[] = [];
    for (
      let key = `${first}-09`;
      key <= monthOf(now) && months.length < 10;
      key = addMonths(key, 1)
    ) {
      months.push(key);
    }
    const receivedBy = (treasurer ?? director)?.id ?? null;
    const methods = ['CASH', 'CASH', 'MOBILE_MONEY', 'BANK_TRANSFER'] as const;
    const rows = [];
    for (const klass of demoClasses) {
      const index = demoClasses.indexOf(klass);
      const monthly = MONTHLY_FEE[index]!;
      for (const studentId of roster.get(klass.id) ?? []) {
        const random = generator(`payments-${studentId}`);
        const method = methods[Math.floor(random() * methods.length)]!;

        // Most pay the registration in September.
        if (random() < 0.9) {
          rows.push({
            studentId,
            amount: REGISTRATION_FEE,
            currencyId,
            type: 'TUITION' as const,
            status: 'PAID' as const,
            paymentDate: utc(first, 9, 2 + Math.floor(random() * 10)),
            description: "Frais d'inscription",
            method,
            feeYear: year,
            receivedBy,
          });
        }

        // Then the months: most are up to date, some are one, two or four months late.
        const roll = random();
        const lag =
          roll < 0.5 ? 0 : roll < 0.7 ? 1 : roll < 0.85 ? 2 : roll < 0.95 ? 4 : months.length;
        const upTo = Math.max(0, months.length - lag);
        const batched = random() < 0.3;
        let batchId: string | null = null;
        months.slice(0, upTo).forEach((month, position) => {
          if (batched && position % 3 === 0) batchId = crypto.randomUUID();
          const paidOn = utc(
            Number(month.slice(0, 4)),
            Number(month.slice(5, 7)),
            3 + Math.floor(random() * 12),
          );
          rows.push({
            studentId,
            amount: monthly,
            currencyId,
            type: 'TUITION' as const,
            status: 'PAID' as const,
            paymentDate: paidOn > now ? now : paidOn,
            description: `Frais scolaires ${month}`,
            method,
            feeMonth: month,
            batchId: batched ? batchId : null,
            receivedBy,
          });
        });
      }
    }
    await insertInChunks(rows, (chunk) => db.insert(payments).values(chunk));
    console.log(`✓ Demo: ${rows.length} payments of school fees`);
  }

  // ── The cash: what the school spent ──────────────────────────────────────────────────────────
  const [spent] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(expenses)
    .where(and(eq(expenses.subSchoolId, subSchoolId), ne(expenses.category, 'SALARIES')));
  if ((spent?.count ?? 0) === 0) {
    const on = (month: number, dayOfMonth: number) => {
      const year_ = month >= 8 ? first : first + 1;
      return day(utc(year_, month, dayOfMonth));
    };
    const others = [
      {
        d: on(9, 4),
        category: 'EVENTS',
        label: 'Cérémonie de rentrée',
        amount: '180000',
        payee: 'Traiteur Mama Yolande',
        method: 'CASH',
      },
      {
        d: on(9, 8),
        category: 'SUPPLIES',
        label: 'Craie, marqueurs et registres',
        amount: '95000',
        payee: 'Librairie Les Mages',
        method: 'CASH',
      },
      {
        d: on(9, 15),
        category: 'UTILITIES',
        label: 'Électricité de septembre',
        amount: '140000',
        payee: 'SNEL',
        method: 'MOBILE_MONEY',
      },
      {
        d: on(9, 15),
        category: 'UTILITIES',
        label: 'Eau de septembre',
        amount: '45000',
        payee: 'REGIDESO',
        method: 'MOBILE_MONEY',
      },
      {
        d: on(10, 6),
        category: 'MAINTENANCE',
        label: 'Réparation des portes des salles 3 et 4',
        amount: '120000',
        payee: 'Menuiserie Kabasele',
        method: 'CASH',
      },
      {
        d: on(10, 14),
        category: 'UTILITIES',
        label: "Électricité d'octobre",
        amount: '152000',
        payee: 'SNEL',
        method: 'MOBILE_MONEY',
      },
      {
        d: on(10, 20),
        category: 'TRANSPORT',
        label: 'Sortie pédagogique au jardin botanique',
        amount: '210000',
        payee: 'Transco',
        method: 'BANK_TRANSFER',
      },
      {
        d: on(11, 5),
        category: 'SUPPLIES',
        label: 'Papier et encre pour les compositions',
        amount: '160000',
        payee: 'Librairie Les Mages',
        method: 'CASH',
      },
      {
        d: on(11, 14),
        category: 'UTILITIES',
        label: 'Électricité de novembre',
        amount: '148000',
        payee: 'SNEL',
        method: 'MOBILE_MONEY',
      },
      {
        d: on(11, 25),
        category: 'TAXES',
        label: 'Taxe de la commune de Gombe',
        amount: '75000',
        payee: 'Commune de Gombe',
        method: 'BANK_TRANSFER',
      },
      {
        d: on(12, 3),
        category: 'MAINTENANCE',
        label: 'Peinture de la cour',
        amount: '230000',
        payee: 'Entreprise Bâtir',
        method: 'BANK_TRANSFER',
      },
      {
        d: on(12, 10),
        category: 'EVENTS',
        label: 'Fête de fin de trimestre',
        amount: '130000',
        payee: null,
        method: 'CASH',
      },
      {
        d: on(12, 14),
        category: 'UTILITIES',
        label: 'Électricité de décembre',
        amount: '155000',
        payee: 'SNEL',
        method: 'MOBILE_MONEY',
      },
    ] as const;
    const rows = others
      .filter((e) => new Date(e.d) <= now)
      .map((e) => ({
        subSchoolId,
        expenseDate: e.d,
        category: e.category,
        label: e.label,
        amount: e.amount,
        currencyId,
        method: e.method,
        payee: e.payee,
        recordedBy: (treasurer ?? director)?.id ?? null,
      }));
    if (rows.length > 0) await db.insert(expenses).values(rows);
    console.log(`✓ Demo: ${rows.length} expenses of the cash`);
  }

  // ── The payroll: a line a month for every teacher and worker, the past months paid ───────────
  const [lines] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(payrolls)
    .where(eq(payrolls.subSchoolId, subSchoolId));
  if ((lines?.count ?? 0) === 0) {
    const staffWorkers = await db
      .select()
      .from(workers)
      .where(eq(workers.subSchoolId, subSchoolId));
    for (const worker of staffWorkers) {
      if (worker.salary) continue;
      const salary =
        worker.jobTitle === 'Trésorier'
          ? '550000'
          : worker.jobTitle === 'Secrétaire'
            ? '450000'
            : '300000';
      await db.update(workers).set({ salary }).where(eq(workers.id, worker.id));
      worker.salary = salary;
    }
    const contracts = await db
      .select({ teacherId: teacherSchools.teacherId, salary: teacherSchools.salary })
      .from(teacherSchools)
      .where(and(eq(teacherSchools.subSchoolId, subSchoolId), eq(teacherSchools.isActive, true)));

    const people = [
      ...contracts.map((c) => ({
        teacherId: c.teacherId as string | null,
        workerId: null as string | null,
        base: c.salary ?? '0',
      })),
      ...staffWorkers.map((w) => ({
        teacherId: null as string | null,
        workerId: w.id as string | null,
        base: w.salary ?? '0',
      })),
    ];
    const thisMonth = monthOf(now);
    const payrollMonths: string[] = [];
    for (
      let key = `${first}-09`;
      key <= thisMonth && payrollMonths.length < 12;
      key = addMonths(key, 1)
    ) {
      payrollMonths.push(key);
    }
    let written = 0;
    for (const month of payrollMonths) {
      const [y, m] = month.split('-').map(Number) as [number, number];
      const start = utc(y, m, 1);
      const end = utc(y, m + 1, 0);
      const settled = month < thisMonth;
      for (const person of people) {
        const random = generator(`payroll-${month}-${person.teacherId ?? person.workerId}`);
        const base = Number(person.base);
        // A bonus in the month of the end-of-year party, a deduction for some unpaid days.
        const bonus = month.endsWith('-12') ? Math.round(base * 0.1) : 0;
        const deduction = random() < 0.08 ? Math.round(base * 0.05) : 0;
        const net = base + bonus - deduction;
        const paidAt = utc(y, m, 27);
        let expenseId: string | null = null;
        if (settled) {
          const [expense] = await db
            .insert(expenses)
            .values({
              subSchoolId,
              expenseDate: day(paidAt),
              category: 'SALARIES',
              label: `Salaire ${month}`,
              amount: String(net),
              currencyId,
              method: 'BANK_TRANSFER',
              recordedBy: (treasurer ?? director)?.id ?? null,
            })
            .returning({ id: expenses.id });
          expenseId = expense!.id;
        }
        await db.insert(payrolls).values({
          subSchoolId,
          teacherId: person.teacherId,
          workerId: person.workerId,
          month,
          baseAmount: String(base),
          bonus: String(bonus),
          deduction: String(deduction),
          note:
            bonus > 0 ? 'Prime de fin de trimestre' : deduction > 0 ? 'Jours non travaillés' : null,
          amount: String(net),
          currencyId,
          periodStart: start,
          periodEnd: end,
          status: settled ? 'PAID' : 'PENDING',
          method: settled ? 'BANK_TRANSFER' : null,
          paidAt: settled ? paidAt : null,
          paidBy: settled ? ((treasurer ?? director)?.id ?? null) : null,
          expenseId,
        });
        written += 1;
      }
    }
    console.log(`✓ Demo: ${written} lines of the payroll`);
  }

  // ── Notices to the classes ───────────────────────────────────────────────────────────────────
  if (director) {
    const daysAgo = (n: number) => new Date(now.getTime() - n * 24 * 3600 * 1000);
    const notices = [
      {
        title: `Rentrée scolaire ${year}`,
        body: 'Les cours reprennent le lundi 1er septembre à 7 h 30. Les élèves viennent en uniforme complet.',
        classes: [] as string[],
        at: utc(first, 8, 28),
      },
      {
        title: 'Compositions du premier trimestre',
        body: 'Les compositions ont lieu du 24 novembre au 5 décembre. Le calendrier est affiché à l’entrée de chaque salle.',
        classes: [] as string[],
        at: utc(first, 11, 10),
      },
      {
        title: 'Réunion des parents de 3ème année secondaire',
        body: 'Les parents des élèves de 3ème année secondaire sont invités à la remise des bulletins, le samedi 20 décembre à 9 h.',
        classes: [demoClasses[3]!.id],
        at: utc(first, 12, 12),
      },
      {
        title: 'Vacances de fin d’année',
        body: 'L’école ferme le 20 décembre et rouvre le lundi 5 janvier. Bonnes fêtes à tous.',
        classes: [] as string[],
        at: daysAgo(10) > utc(first, 12, 15) ? daysAgo(10) : utc(first, 12, 15),
      },
    ].filter((n) => n.at <= now);
    for (const notice of notices) {
      const [found] = await db
        .select({ id: announcements.id })
        .from(announcements)
        .where(
          and(eq(announcements.subSchoolId, subSchoolId), eq(announcements.title, notice.title)),
        );
      if (found) continue;
      const [row] = await db
        .insert(announcements)
        .values({
          subSchoolId,
          authorId: director.id,
          title: notice.title,
          body: notice.body,
          createdAt: notice.at,
        })
        .returning({ id: announcements.id });
      if (notice.classes.length > 0) {
        await db
          .insert(announcementClasses)
          .values(notice.classes.map((classId) => ({ announcementId: row!.id, classId })));
      }
    }
    console.log('✓ Demo: notices');
  }
}
