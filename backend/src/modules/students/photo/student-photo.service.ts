import { and, eq, inArray } from 'drizzle-orm';
import sharp from 'sharp';
import { db } from '@/db';
import { attachments, enrollments, studentPhotos, students } from '@/db/schema';
import { storage } from '@/config/storage';
import { AppError } from '@/shared/errors/app-error';

/** What a photo may be when it arrives: a picture of at most 6 MB and 25 million pixels. */
export const PHOTO_MAX_UPLOAD = '6mb';
const MAX_PIXELS = 25_000_000;
const FORMATS = ['jpeg', 'png', 'webp'];

/** The size a photo is kept at: a passport-like portrait, enough for a card or a report card. */
const WIDTH = 300;
const HEIGHT = 390;

/** A portrait of this size, as a JPEG: from the picture sent, whatever its size and orientation. */
export async function reduce(
  input: Buffer | Uint8Array,
  size: { width: number; height: number } = { width: WIDTH, height: HEIGHT },
): Promise<Buffer> {
  return sharp(Buffer.from(input), { limitInputPixels: MAX_PIXELS, failOn: 'error' })
    .rotate()
    .resize(size.width, size.height, { fit: 'cover', position: 'attention' })
    .jpeg({ quality: 82 })
    .toBuffer();
}

/**
 * Turns what was sent into the photo of a student: a JPEG of 300 × 390, with no metadata. The
 * format is read from the bytes, not from what the request claims; an SVG can carry code, so it
 * is refused.
 */
export async function toStudentPhoto(input: Buffer): Promise<Buffer> {
  let format: string | undefined;
  try {
    format = (await sharp(input, { limitInputPixels: MAX_PIXELS, failOn: 'error' }).metadata())
      .format;
  } catch {
    throw new AppError('BAD_REQUEST', "Ce fichier n'est pas une image lisible", 400);
  }
  if (!format || !FORMATS.includes(format)) {
    throw new AppError('BAD_REQUEST', 'La photo doit être une image JPEG, PNG ou WebP', 415);
  }
  try {
    return await reduce(input);
  } catch {
    throw new AppError('BAD_REQUEST', "Ce fichier n'est pas une image lisible", 400);
  }
}

const dataUrl = (bytes: Buffer | Uint8Array) =>
  `data:image/jpeg;base64,${Buffer.from(bytes).toString('base64')}`;

/**
 * The photos of the students of a campus. A photo is the one sent for the student; failing that, the
 * validated photo of their enrolment file, so that what was uploaded there before still counts.
 */
export class StudentPhotoService {
  /** The enrolment photos that were validated, newest first, by student. */
  private async enrolmentPhotos(studentIds: string[]) {
    const keys = new Map<string, string>();
    if (studentIds.length === 0) return keys;
    const rows = await db
      .select({
        studentId: enrollments.studentId,
        key: attachments.key,
        mimeType: attachments.mimeType,
        createdAt: attachments.createdAt,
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
      );
    rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    for (const row of rows) {
      if (/^image\/(jpeg|png|webp)$/.test(row.mimeType) && !keys.has(row.studentId)) {
        keys.set(row.studentId, row.key);
      }
    }
    return keys;
  }

  /** Which of these students have a photo, whichever way it came. */
  async hasPhoto(studentIds: string[]): Promise<Set<string>> {
    if (studentIds.length === 0) return new Set();
    const own = await db
      .select({ id: studentPhotos.studentId })
      .from(studentPhotos)
      .where(inArray(studentPhotos.studentId, studentIds));
    const have = new Set(own.map((row) => row.id));
    const rest = studentIds.filter((id) => !have.has(id));
    for (const id of (await this.enrolmentPhotos(rest)).keys()) have.add(id);
    return have;
  }

  /** The photo of a student as a JPEG, or null when there is none to read. */
  async find(studentId: string): Promise<Buffer | null> {
    const [own] = await db
      .select({ data: studentPhotos.data })
      .from(studentPhotos)
      .where(eq(studentPhotos.studentId, studentId));
    if (own) return own.data;

    const key = (await this.enrolmentPhotos([studentId])).get(studentId);
    if (!key) return null;
    try {
      return await reduce(await storage.get(key));
    } catch {
      // A file that is gone or is not a picture: there is no photo to show.
      return null;
    }
  }

  /** Photos as small data URLs for a card, by student; students without one are left out. */
  async dataUrls(
    studentIds: string[],
    size = { width: 200, height: 260 },
  ): Promise<Map<string, string>> {
    const urls = new Map<string, string>();
    await Promise.all(
      studentIds.map(async (id) => {
        const photo = await this.find(id);
        if (!photo) return;
        try {
          urls.set(id, dataUrl(await reduce(photo, size)));
        } catch {
          // Unreadable: no photo.
        }
      }),
    );
    return urls;
  }

  /** The photo of a student of this campus as a data URL, or null. */
  async dataUrlOf(studentId: string): Promise<string | null> {
    const photo = await this.find(studentId);
    return photo ? dataUrl(photo) : null;
  }

  /** Whether the student belongs to the campus (and is not removed). */
  async assertStudent(studentId: string, subSchoolId: string): Promise<void> {
    const [row] = await db
      .select({ id: students.id, deletedAt: students.deletedAt })
      .from(students)
      .where(and(eq(students.id, studentId), eq(students.subSchoolId, subSchoolId)));
    if (!row || row.deletedAt) throw new AppError('NOT_FOUND', 'Élève introuvable', 404);
  }

  async set(studentId: string, subSchoolId: string, picture: Buffer): Promise<void> {
    await this.assertStudent(studentId, subSchoolId);
    const data = await toStudentPhoto(picture);
    const now = new Date();
    await db
      .insert(studentPhotos)
      .values({ studentId, subSchoolId, mime: 'image/jpeg', data, updatedAt: now })
      .onConflictDoUpdate({
        target: studentPhotos.studentId,
        set: { mime: 'image/jpeg', data, updatedAt: now },
      });
  }

  /** Takes the photo sent away; one from the enrolment file, if any, shows again. */
  async remove(studentId: string, subSchoolId: string): Promise<void> {
    await this.assertStudent(studentId, subSchoolId);
    await db.delete(studentPhotos).where(eq(studentPhotos.studentId, studentId));
  }
}
