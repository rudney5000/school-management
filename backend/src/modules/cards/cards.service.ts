import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import QRCode from 'qrcode';
import { db } from '@/db';
import {
  classes,
  enrollments,
  isCurrentEnrollment,
  isEnrollmentOfYear,
  studentCards,
  students,
  subSchools,
} from '@/db/schema';
import { maskName } from '@school-hub/documents';
import { schoolYearOf } from '@/modules/documents/collectors/bulletin.collector';
import { StudentPhotoService } from '@/modules/students/photo/student-photo.service';
import { AppError } from '@/shared/errors/app-error';

const notFound = (what: string) => new AppError('NOT_FOUND', `${what} introuvable`, 404);

/** What a person quotes to find a card again: the start of its id. */
export const numberOf = (cardId: string): string => cardId.slice(0, 8).toUpperCase();

export type CardStatus = 'valid' | 'revoked' | 'expired';

/**
 * The cards of the students of a campus. A student has one card per school year; the id of the card
 * is what its QR code carries, and what the public check looks up.
 */
export class CardsService {
  private readonly photos = new StudentPhotoService();

  /** The school year of the day, as `2026-2027`. */
  schoolYear(today = new Date()): string {
    return schoolYearOf(today);
  }

  private async classOf(classId: string, subSchoolId: string) {
    const [row] = await db
      .select({ id: classes.id, name: classes.name })
      .from(classes)
      .where(and(eq(classes.id, classId), eq(classes.subSchoolId, subSchoolId)));
    if (!row) throw notFound('Classe');
    return row;
  }

  /** The students of a class, each with the card they hold this school year, if any. */
  async classCards(classId: string, subSchoolId: string) {
    const klass = await this.classOf(classId, subSchoolId);
    const schoolYear = this.schoolYear();

    const enrolled = await db
      .select({ id: students.id, firstName: students.firstName, lastName: students.lastName })
      .from(enrollments)
      .innerJoin(students, eq(students.id, enrollments.studentId))
      .where(
        and(
          eq(enrollments.classId, classId),
          isCurrentEnrollment(),
          isNull(students.deletedAt),
          eq(students.isActive, true),
        ),
      )
      .orderBy(asc(students.lastName), asc(students.firstName));

    const ids = enrolled.map((student) => student.id);
    const held = ids.length
      ? await db
          .select({
            id: studentCards.id,
            studentId: studentCards.studentId,
            issuedAt: studentCards.issuedAt,
          })
          .from(studentCards)
          .where(
            and(
              inArray(studentCards.studentId, ids),
              eq(studentCards.schoolYear, schoolYear),
              isNull(studentCards.revokedAt),
            ),
          )
      : [];
    const withPhoto = await this.photos.hasPhoto(ids);

    return {
      class: klass,
      schoolYear,
      students: enrolled.map((student) => {
        const card = held.find((row) => row.studentId === student.id);
        return {
          studentId: student.id,
          firstName: student.firstName,
          lastName: student.lastName,
          hasPhoto: withPhoto.has(student.id),
          card: card ? { id: card.id, number: numberOf(card.id), issuedAt: card.issuedAt } : null,
        };
      }),
    };
  }

  /**
   * Gives each student the card of the school year, ready to print: the one they hold, or a new
   * one. Asking again for the same students prints the same cards.
   */
  async issue(studentIds: string[], subSchoolId: string, issuedBy: string) {
    const wanted = [...new Set(studentIds)];
    const found = await db
      .select({ id: students.id, firstName: students.firstName, lastName: students.lastName })
      .from(students)
      .where(
        and(
          inArray(students.id, wanted),
          eq(students.subSchoolId, subSchoolId),
          isNull(students.deletedAt),
          eq(students.isActive, true),
        ),
      );
    // A student of another school, or one that is gone, is not "left out": nothing is printed.
    if (found.length !== wanted.length) throw notFound('Élève');

    const baseUrl = process.env.APP_BASE_URL;
    if (!baseUrl) {
      throw new AppError(
        'NOT_CONFIGURED',
        'APP_BASE_URL is not set: the QR codes of the cards need the address of the app',
        503,
      );
    }

    const schoolYear = this.schoolYear();
    const held = await db
      .select({ id: studentCards.id, studentId: studentCards.studentId })
      .from(studentCards)
      .where(
        and(
          inArray(studentCards.studentId, wanted),
          eq(studentCards.schoolYear, schoolYear),
          isNull(studentCards.revokedAt),
        ),
      );
    const cardOf = new Map(held.map((card) => [card.studentId, card.id]));

    const missing = wanted.filter((id) => !cardOf.has(id));
    if (missing.length > 0) {
      const created = await db
        .insert(studentCards)
        .values(missing.map((studentId) => ({ studentId, subSchoolId, schoolYear, issuedBy })))
        .onConflictDoNothing()
        .returning({ id: studentCards.id, studentId: studentCards.studentId });
      for (const card of created) cardOf.set(card.studentId, card.id);
      // Someone issued it at the same moment: read what is there.
      const lost = missing.filter((id) => !cardOf.has(id));
      if (lost.length > 0) {
        const again = await db
          .select({ id: studentCards.id, studentId: studentCards.studentId })
          .from(studentCards)
          .where(
            and(
              inArray(studentCards.studentId, lost),
              eq(studentCards.schoolYear, schoolYear),
              isNull(studentCards.revokedAt),
            ),
          );
        for (const card of again) cardOf.set(card.studentId, card.id);
      }
    }

    const classOf = new Map(
      (
        await db
          .select({ studentId: enrollments.studentId, name: classes.name })
          .from(enrollments)
          .innerJoin(classes, eq(classes.id, enrollments.classId))
          .where(and(inArray(enrollments.studentId, wanted), isCurrentEnrollment()))
      ).map((row) => [row.studentId, row.name]),
    );
    const photos = await this.photos.dataUrls(wanted);

    const cards = await Promise.all(
      found
        .sort(
          (a, b) => a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName),
        )
        .map(async (student) => {
          const id = cardOf.get(student.id)!;
          const verifyUrl = `${baseUrl.replace(/\/+$/, '')}/verify/card/${id}`;
          return {
            cardId: id,
            number: numberOf(id),
            studentId: student.id,
            firstName: student.firstName,
            lastName: student.lastName,
            className: classOf.get(student.id) ?? null,
            schoolYear,
            photo: photos.get(student.id) ?? null,
            qr: await QRCode.toDataURL(verifyUrl, {
              margin: 1,
              width: 320,
              errorCorrectionLevel: 'M',
            }),
          };
        }),
    );
    return { schoolYear, cards };
  }

  /** A card that is lost stops working; the student gets a new one the next time it is printed. */
  async revoke(cardId: string, subSchoolId: string) {
    const [card] = await db
      .select({ id: studentCards.id, revokedAt: studentCards.revokedAt })
      .from(studentCards)
      .where(and(eq(studentCards.id, cardId), eq(studentCards.subSchoolId, subSchoolId)));
    if (!card) throw notFound('Carte');
    if (card.revokedAt) throw new AppError('CONFLICT', 'Cette carte est déjà annulée', 409);
    await db.update(studentCards).set({ revokedAt: new Date() }).where(eq(studentCards.id, cardId));
  }

  /** What anyone who scans a card may learn: whether it is good, and whose, partly hidden. */
  async verify(cardId: string, today = new Date()) {
    const [row] = await db
      .select({
        id: studentCards.id,
        schoolYear: studentCards.schoolYear,
        revokedAt: studentCards.revokedAt,
        firstName: students.firstName,
        lastName: students.lastName,
        isActive: students.isActive,
        deletedAt: students.deletedAt,
        schoolName: subSchools.name,
        studentId: students.id,
      })
      .from(studentCards)
      .innerJoin(students, eq(students.id, studentCards.studentId))
      .innerJoin(subSchools, eq(subSchools.id, studentCards.subSchoolId))
      .where(eq(studentCards.id, cardId));
    if (!row) throw notFound('Carte');

    const [klass] = await db
      .select({ name: classes.name })
      .from(enrollments)
      .innerJoin(classes, eq(classes.id, enrollments.classId))
      .where(and(eq(enrollments.studentId, row.studentId), isEnrollmentOfYear(row.schoolYear)))
      .limit(1);

    const status: CardStatus =
      row.revokedAt || row.deletedAt || !row.isActive
        ? 'revoked'
        : row.schoolYear !== this.schoolYear(today)
          ? 'expired'
          : 'valid';
    return {
      number: numberOf(row.id),
      status,
      schoolName: row.schoolName,
      schoolYear: row.schoolYear,
      studentName: maskName(`${row.firstName} ${row.lastName}`),
      className: klass?.name ?? null,
    };
  }
}
