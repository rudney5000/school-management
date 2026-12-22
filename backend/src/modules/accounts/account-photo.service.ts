import { and, eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import { parents, students, teachers, teacherSchools, userPhotos, users } from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';
import { dataUrl, toPortrait } from '@/shared/utils/portrait';
import { StudentPhotoService } from '@/modules/students/photo/student-photo.service';

export type PersonKind = 'teacher' | 'parent';

/**
 * The photos of accounts. A teacher, a parent or a member of the administration has one photo, on
 * their account. A student's photo stays on their record, where the school cards read it: a student
 * who signs in sets that one.
 */
export class AccountPhotoService {
  private readonly studentPhotos = new StudentPhotoService();

  private column(kind: PersonKind) {
    return kind === 'teacher' ? users.teacherId : users.parentId;
  }

  /** Which of these people (by the id of their record) have a photo on their account. */
  async hasPhoto(kind: PersonKind, personIds: string[]): Promise<Set<string>> {
    if (personIds.length === 0) return new Set();
    const column = this.column(kind);
    const rows = await db
      .select({ personId: column })
      .from(users)
      .innerJoin(userPhotos, eq(userPhotos.userId, users.id))
      .where(inArray(column, personIds));
    return new Set(rows.map((row) => row.personId!));
  }

  /** The account of a teacher or a parent, or a 404 when the person has none. */
  async accountOf(kind: PersonKind, personId: string): Promise<string> {
    const [row] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(this.column(kind), personId))
      .limit(1);
    if (!row) throw new AppError('NOT_FOUND', "Cette personne n'a pas de compte", 404);
    return row.id;
  }

  /** Whether the teacher or the parent belongs to the campus. */
  async assertPerson(kind: PersonKind, personId: string, subSchoolId: string): Promise<void> {
    const [row] =
      kind === 'teacher'
        ? await db
            .select({ id: teachers.id })
            .from(teacherSchools)
            .innerJoin(teachers, eq(teachers.id, teacherSchools.teacherId))
            .where(and(eq(teachers.id, personId), eq(teacherSchools.subSchoolId, subSchoolId)))
        : await db
            .select({ id: parents.id })
            .from(parents)
            .where(and(eq(parents.id, personId), eq(parents.subSchoolId, subSchoolId)));
    if (!row) {
      throw new AppError(
        'NOT_FOUND',
        kind === 'teacher' ? 'Enseignant introuvable' : 'Parent introuvable',
        404,
      );
    }
  }

  /** The record of a parent that this account is the parent of, or undefined. */
  async parentOf(userId: string): Promise<string | undefined> {
    const [row] = await db
      .select({ parentId: users.parentId })
      .from(users)
      .where(eq(users.id, userId));
    return row?.parentId ?? undefined;
  }

  async dataUrlOf(userId: string): Promise<string | null> {
    const [row] = await db
      .select({ data: userPhotos.data })
      .from(userPhotos)
      .where(eq(userPhotos.userId, userId));
    return row ? dataUrl(row.data) : null;
  }

  async set(userId: string, picture: Buffer): Promise<void> {
    const data = await toPortrait(picture);
    const now = new Date();
    await db
      .insert(userPhotos)
      .values({ userId, mime: 'image/jpeg', data, updatedAt: now })
      .onConflictDoUpdate({
        target: userPhotos.userId,
        set: { mime: 'image/jpeg', data, updatedAt: now },
      });
  }

  async remove(userId: string): Promise<void> {
    await db.delete(userPhotos).where(eq(userPhotos.userId, userId));
  }

  /** The student record behind an account that is a student's, with its campus. */
  private async studentOf(userId: string) {
    const [row] = await db
      .select({ studentId: students.id, subSchoolId: students.subSchoolId })
      .from(users)
      .innerJoin(students, eq(students.id, users.studentId))
      .where(eq(users.id, userId));
    return row;
  }

  /** The photo of the person signed in, as a data URL, or null. */
  async mine(userId: string): Promise<string | null> {
    const student = await this.studentOf(userId);
    return student ? this.studentPhotos.dataUrlOf(student.studentId) : this.dataUrlOf(userId);
  }

  async setMine(userId: string, picture: Buffer): Promise<void> {
    const student = await this.studentOf(userId);
    if (student) await this.studentPhotos.set(student.studentId, student.subSchoolId, picture);
    else await this.set(userId, picture);
  }

  async removeMine(userId: string): Promise<void> {
    const student = await this.studentOf(userId);
    if (student) await this.studentPhotos.remove(student.studentId, student.subSchoolId);
    else await this.remove(userId);
  }
}
