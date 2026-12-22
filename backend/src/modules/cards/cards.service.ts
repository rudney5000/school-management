import { and, asc, desc, eq, inArray, isNull } from 'drizzle-orm';
import QRCode from 'qrcode';
import sharp from 'sharp';
import { db } from '@/db';
import {
  attachments,
  classes,
  enrollments,
  isActiveEnrollment,
  studentCards,
  students,
  subSchools,
} from '@/db/schema';
import { storage } from '@/config/storage';
import { maskName } from '@school-hub/documents';
import { schoolYearOf } from '@/modules/documents/collectors/bulletin.collector';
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

  /** The validated photo of an enrolment file, by student; the newest when there are several. */
  private async photoKeys(studentIds: string[]) {
    const keys = new Map<string, { key: string; mimeType: string }>();
    if (studentIds.length === 0) return keys;
    const rows = await db
      .select({
        studentId: enrollments.studentId,
        key: attachments.key,
        mimeType: attachments.mimeType,
      })
      .from(attachments)
      .innerJoin(enrollments, eq(enrollments.id, attachments.attachableId))
      .where(
        and(
          eq(attachments.attachableType, 'enrollment'),
          eq(attachments.category, 'student_photo'),
          eq(attachments.status, 'validated'),
          inArray(enrollments.studentId, studentIds),
        ),
      )
      .orderBy(desc(attachments.createdAt));
    for (const row of rows) {
      if (/^image\/(jpeg|png|webp)$/.test(row.mimeType) && !keys.has(row.studentId)) {
        keys.set(row.studentId, { key: row.key, mimeType: row.mimeType });
      }
    }
    return keys;
  }

  /** The photo as a small picture the card prints, or null when there is none to read. */
  private async photoOf(photo: { key: string }): Promise<string | null> {
    try {
      const bytes = await storage.get(photo.key);
      const small = await sharp(Buffer.from(bytes))
        .rotate()
        .resize(200, 260, { fit: 'cover', position: 'attention' })
        .jpeg({ quality: 80 })
        .toBuffer();
      return `data:image/jpeg;base64,${small.toString('base64')}`;
    } catch {
      // A file that is gone or is not a picture: the card shows the initials instead.
      return null;
    }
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
          isActiveEnrollment(),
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
    const photos = await this.photoKeys(ids);

    return {
      class: klass,
      schoolYear,
      students: enrolled.map((student) => {
        const card = held.find((row) => row.studentId === student.id);
        return {
          studentId: student.id,
          firstName: student.firstName,
          lastName: student.lastName,
          hasPhoto: photos.has(student.id),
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
          .where(and(inArray(enrollments.studentId, wanted), isActiveEnrollment()))
      ).map((row) => [row.studentId, row.name]),
    );
    const photoKeys = await this.photoKeys(wanted);

    const cards = await Promise.all(
      found
        .sort(
          (a, b) => a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName),
        )
        .map(async (student) => {
          const id = cardOf.get(student.id)!;
          const verifyUrl = `${baseUrl.replace(/\/+$/, '')}/verify/card/${id}`;
          const photoKey = photoKeys.get(student.id);
          return {
            cardId: id,
            number: numberOf(id),
            studentId: student.id,
            firstName: student.firstName,
            lastName: student.lastName,
            className: classOf.get(student.id) ?? null,
            schoolYear,
            photo: photoKey ? await this.photoOf(photoKey) : null,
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
      .where(and(eq(enrollments.studentId, row.studentId), isActiveEnrollment()))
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
