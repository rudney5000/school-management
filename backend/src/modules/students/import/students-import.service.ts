import { randomUUID } from 'node:crypto';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/db';
import { classes, enrollments, students } from '@/db/schema';
import { nextMatricules, yearOfDate } from '../matricule';
import { AppError } from '@/shared/errors/app-error';
import { isUniqueViolation } from '@/shared/utils/pg-errors';
import {
  fold,
  isPlausibleBirthDate,
  mapColumns,
  missingFields,
  parseCsv,
  parseDate,
  parseGender,
  parseRegime,
  parseYesNo,
  parsePhone,
  type Field,
} from './import-table';

export const MAX_ROWS = 1000;

export interface ImportInput {
  subSchoolId: string;
  /** Every student without a class of their own in the file goes to this one. */
  classId?: string;
  /** Looks and tells; creates nothing. */
  dryRun: boolean;
  table?: { headers: string[]; rows: Array<Array<string | null>> };
  csv?: string;
}

/** What is wrong with a row, as a code the screen writes in the person's language. */
export type RowProblem =
  | { code: 'required'; field: Field }
  | { code: 'tooLong'; field: Field }
  | { code: 'invalidGender'; value: string }
  | { code: 'invalidDate'; field: Field; value: string }
  | { code: 'implausibleDate'; value: string }
  | { code: 'invalidEmail'; value: string }
  | { code: 'emailTaken'; value: string }
  | { code: 'matriculeTaken'; value: string }
  | { code: 'invalidRegime'; value: string }
  | { code: 'invalidYesNo'; value: string }
  | { code: 'invalidPhone'; value: string }
  | { code: 'unknownClass'; value: string };

export interface RowReport {
  /** The line in the file: the first line is the headers. */
  line: number;
  status: 'ok' | 'duplicate' | 'error';
  /** Who the row says it is, as far as it could be read. */
  student: {
    lastName: string;
    firstName: string;
    gender?: string;
    dateOfBirth?: string;
    className?: string;
  };
  problems: RowProblem[];
  /** For a duplicate: already in the school, or earlier in the same file. */
  duplicateOf?: 'school' | 'file';
}

interface Prepared {
  id: string;
  firstName: string;
  lastName: string;
  gender: 'male' | 'female';
  dateOfBirth: string;
  birthPlace: string | null;
  /** The one the file gives, else the next of the campus once the rows are written. */
  matricule: string | null;
  nationality: string | null;
  regime: 'day' | 'boarding' | 'half_boarding' | null;
  stateAssigned: boolean | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  enrollmentDate: string;
  classId: string | null;
}

const emailSchema = z.string().email();
const LIMITS: Partial<Record<Field, number>> = {
  lastName: 100,
  firstName: 100,
  birthPlace: 120,
  matricule: 40,
  nationality: 60,
  address: 300,
};

/** Who a student is, whatever the case or the accents: the key two rows of one student share. */
const keyOf = (first: string, last: string, birth: string) =>
  `${fold(first)}|${fold(last)}|${birth}`;

const today = () => new Date().toISOString().slice(0, 10);

/**
 * Reads a school's list of students and creates them: a first pass (`dryRun`) tells what would
 * happen, row by row, and the second creates the rows that are fine. A row that is wrong, or a
 * student already in the school, is left out and reported: nothing is half-written.
 */
export class StudentsImportService {
  async run(input: ImportInput) {
    const table = input.table ?? parseCsv(input.csv ?? '');
    if (table.rows.length > MAX_ROWS) {
      throw new AppError('BAD_REQUEST', `Au plus ${MAX_ROWS} élèves à la fois`, 400);
    }

    const columns = mapColumns(table.headers);
    const missing = missingFields(columns);
    const empty = { columns, missing, rows: [] as RowReport[], summary: tally([]), imported: 0 };
    if (missing.length > 0) {
      if (!input.dryRun) throw new AppError('BAD_REQUEST', 'Colonnes manquantes', 400);
      return empty;
    }

    const classIds = await this.classesOf(input.subSchoolId);
    if (input.classId && ![...classIds.values()].includes(input.classId)) {
      throw new AppError('NOT_FOUND', 'Classe introuvable', 404);
    }
    const known = await this.knownStudents(input.subSchoolId);
    const emails = await this.takenEmails(table.rows, columns);
    const matricules = await this.takenMatricules(input.subSchoolId, table.rows, columns);

    const at = (row: Array<string | null>, field: Field): string | undefined => {
      const column = columns.find((c) => c.field === field);
      const value = column ? row[column.index] : undefined;
      const text = value?.replace(/\s+/g, ' ').trim();
      return text ? text : undefined;
    };

    const seen = new Set<string>();
    const seenEmails = new Set<string>();
    const seenMatricules = new Set<string>();
    const reports: RowReport[] = [];
    const ready: Prepared[] = [];

    table.rows.forEach((row, index) => {
      const problems: RowProblem[] = [];
      const need = (field: Field, value: string | undefined) => {
        if (value === undefined) problems.push({ code: 'required', field });
        else if (value.length > (LIMITS[field] ?? 1000)) problems.push({ code: 'tooLong', field });
        return value;
      };

      const last = need('lastName', at(row, 'lastName'));
      const post = at(row, 'postName');
      const lastName = last && post ? `${last} ${post}` : last;
      const firstName = need('firstName', at(row, 'firstName'));
      if (lastName && lastName.length > 100) problems.push({ code: 'tooLong', field: 'lastName' });

      const genderText = need('gender', at(row, 'gender'));
      const gender = genderText ? parseGender(genderText) : null;
      if (genderText && !gender) problems.push({ code: 'invalidGender', value: genderText });

      const birthText = need('dateOfBirth', at(row, 'dateOfBirth'));
      const dateOfBirth = birthText ? parseDate(birthText) : null;
      if (birthText && !dateOfBirth) {
        problems.push({ code: 'invalidDate', field: 'dateOfBirth', value: birthText });
      } else if (dateOfBirth && !isPlausibleBirthDate(dateOfBirth)) {
        problems.push({ code: 'implausibleDate', value: birthText! });
      }

      const enrollmentText = at(row, 'enrollmentDate');
      const enrollmentDate = enrollmentText ? parseDate(enrollmentText) : today();
      if (enrollmentText && !enrollmentDate) {
        problems.push({ code: 'invalidDate', field: 'enrollmentDate', value: enrollmentText });
      }

      const birthPlace = at(row, 'birthPlace');
      if (birthPlace && birthPlace.length > LIMITS.birthPlace!) {
        problems.push({ code: 'tooLong', field: 'birthPlace' });
      }
      const address = at(row, 'address');
      if (address && address.length > LIMITS.address!) {
        problems.push({ code: 'tooLong', field: 'address' });
      }

      const emailText = at(row, 'email')?.toLowerCase();
      if (emailText && !emailSchema.safeParse(emailText).success) {
        problems.push({ code: 'invalidEmail', value: emailText });
      }

      const matricule = at(row, 'matricule');
      if (matricule && matricule.length > LIMITS.matricule!) {
        problems.push({ code: 'tooLong', field: 'matricule' });
      }

      const nationality = at(row, 'nationality');
      if (nationality && nationality.length > LIMITS.nationality!) {
        problems.push({ code: 'tooLong', field: 'nationality' });
      }
      const regimeText = at(row, 'regime');
      const regime = regimeText ? parseRegime(regimeText) : null;
      if (regimeText && !regime) problems.push({ code: 'invalidRegime', value: regimeText });
      const assignedText = at(row, 'stateAssigned');
      const stateAssigned = assignedText ? parseYesNo(assignedText) : null;
      if (assignedText && stateAssigned === null) {
        problems.push({ code: 'invalidYesNo', value: assignedText });
      }

      const phoneText = at(row, 'phone');
      const phone = phoneText ? parsePhone(phoneText) : null;
      if (phoneText && !phone) problems.push({ code: 'invalidPhone', value: phoneText });

      const className = at(row, 'className');
      let classId = input.classId ?? null;
      if (className) {
        classId = classIds.get(fold(className)) ?? null;
        if (!classId) problems.push({ code: 'unknownClass', value: className });
      }

      const report: RowReport = {
        line: index + 2,
        status: 'ok',
        student: {
          lastName: lastName ?? '',
          firstName: firstName ?? '',
          ...(gender ? { gender } : {}),
          ...(dateOfBirth ? { dateOfBirth } : {}),
          ...(className ? { className } : {}),
        },
        problems,
      };

      if (problems.length > 0) {
        report.status = 'error';
      } else {
        const key = keyOf(firstName!, lastName!, dateOfBirth!);
        if (known.has(key) || seen.has(key)) {
          report.status = 'duplicate';
          report.duplicateOf = known.has(key) ? 'school' : 'file';
        } else if (emailText && (emails.has(emailText) || seenEmails.has(emailText))) {
          report.status = 'error';
          problems.push({ code: 'emailTaken', value: emailText });
        } else if (
          matricule &&
          (matricules.has(matricule.toLowerCase()) || seenMatricules.has(matricule.toLowerCase()))
        ) {
          report.status = 'error';
          problems.push({ code: 'matriculeTaken', value: matricule });
        } else {
          seen.add(key);
          if (emailText) seenEmails.add(emailText);
          if (matricule) seenMatricules.add(matricule.toLowerCase());
          ready.push({
            id: randomUUID(),
            firstName: firstName!,
            lastName: lastName!,
            gender: gender!,
            dateOfBirth: dateOfBirth!,
            birthPlace: birthPlace ?? null,
            matricule: matricule ?? null,
            nationality: nationality ?? null,
            regime,
            stateAssigned,
            email: emailText ?? null,
            phone,
            address: address ?? null,
            enrollmentDate: enrollmentDate!,
            classId,
          });
        }
      }
      reports.push(report);
    });

    const imported = input.dryRun ? 0 : await this.create(input.subSchoolId, ready);
    return { columns, missing, rows: reports, summary: tally(reports), imported };
  }

  /** The classes of the campus by their name without case or accents. */
  private async classesOf(subSchoolId: string): Promise<Map<string, string>> {
    const rows = await db
      .select({ id: classes.id, name: classes.name })
      .from(classes)
      .where(eq(classes.subSchoolId, subSchoolId));
    return new Map(rows.map((row) => [fold(row.name), row.id]));
  }

  private async knownStudents(subSchoolId: string): Promise<Set<string>> {
    const rows = await db
      .select({
        firstName: students.firstName,
        lastName: students.lastName,
        dateOfBirth: students.dateOfBirth,
      })
      .from(students)
      .where(and(eq(students.subSchoolId, subSchoolId), isNull(students.deletedAt)));
    return new Set(rows.map((row) => keyOf(row.firstName, row.lastName, row.dateOfBirth)));
  }

  /** The addresses of the file that a student, of any school, already has: they are unique. */
  private async takenEmails(
    rows: Array<Array<string | null>>,
    columns: ReturnType<typeof mapColumns>,
  ): Promise<Set<string>> {
    const column = columns.find((c) => c.field === 'email');
    if (!column) return new Set();
    const wanted = [
      ...new Set(
        rows
          .map((row) => row[column.index]?.trim().toLowerCase())
          .filter((email): email is string => !!email),
      ),
    ];
    if (wanted.length === 0) return new Set();
    const found = await db
      .select({ email: students.email })
      .from(students)
      .where(
        sql`lower(${students.email}) in (${sql.join(
          wanted.map((e) => sql`${e}`),
          sql`, `,
        )})`,
      );
    return new Set(found.map((row) => row.email!.toLowerCase()));
  }

  /** The matricules of the file that a student of the campus already has. */
  private async takenMatricules(
    subSchoolId: string,
    rows: Array<Array<string | null>>,
    columns: ReturnType<typeof mapColumns>,
  ): Promise<Set<string>> {
    const column = columns.find((c) => c.field === 'matricule');
    if (!column) return new Set();
    const wanted = [
      ...new Set(
        rows
          .map((row) => row[column.index]?.replace(/\s+/g, ' ').trim().toLowerCase())
          .filter((value): value is string => !!value),
      ),
    ];
    if (wanted.length === 0) return new Set();
    const found = await db
      .select({ matricule: students.matricule })
      .from(students)
      .where(
        and(
          eq(students.subSchoolId, subSchoolId),
          sql`lower(${students.matricule}) in (${sql.join(
            wanted.map((m) => sql`${m}`),
            sql`, `,
          )})`,
        ),
      );
    return new Set(found.map((row) => row.matricule!.toLowerCase()));
  }

  private async create(subSchoolId: string, ready: Prepared[]): Promise<number> {
    if (ready.length === 0) return 0;
    try {
      await db.transaction(async (tx) => {
        // The rows the file gave no matricule to get the next ones of the campus, in file order.
        const without = ready.filter((student) => !student.matricule);
        const given = await nextMatricules(
          tx,
          subSchoolId,
          without.map((student) => yearOfDate(student.enrollmentDate)),
        );
        without.forEach((student, i) => {
          student.matricule = given[i];
        });
        await tx.insert(students).values(
          ready.map(({ classId: _classId, ...student }) => ({
            ...student,
            subSchoolId,
            isActive: true,
          })),
        );
        const enrolled = ready.filter((student) => student.classId);
        if (enrolled.length > 0) {
          await tx
            .insert(enrollments)
            .values(enrolled.map((s) => ({ studentId: s.id, classId: s.classId! })));
        }
      });
    } catch (error) {
      // Someone took an address between the first look and the write: nothing was written.
      if (isUniqueViolation(error)) {
        throw new AppError(
          'CONFLICT',
          'Une adresse e-mail ou un matricule du fichier est déjà utilisé',
          409,
        );
      }
      throw error;
    }
    return ready.length;
  }
}

function tally(rows: RowReport[]) {
  return {
    ok: rows.filter((row) => row.status === 'ok').length,
    duplicate: rows.filter((row) => row.status === 'duplicate').length,
    error: rows.filter((row) => row.status === 'error').length,
  };
}
