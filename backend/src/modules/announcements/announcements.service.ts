import { and, desc, eq, exists, inArray, notExists, or, sql } from 'drizzle-orm';
import { db } from '@/db';
import {
  announcementClasses,
  announcements,
  classes,
  enrollments,
  isCurrentEnrollment,
  parentStudents,
  teacherSchools,
  teachers,
  users,
  workers,
} from '@/db/schema';
import { notify } from '@/modules/notifications/notifications.service';
import { AppError } from '@/shared/errors/app-error';
import { readableClassIds, teacherScope } from '@/shared/utils/resolvers/readable-students';
import type { CreateAnnouncementDto } from './announcements.schema';

type Who = { id: string; role: string };

/** Who sees every announcement of the school, and may remove any of them. */
const STAFF = ['super_admin', 'admin', 'director', 'secretary'];
const MANAGERS = ['super_admin', 'admin', 'director'];

const LIST_SIZE = 100;

/**
 * Announcements to the classes of a school, from its teachers (to their own classes) and its
 * direction (to any class, or to the whole school). A student or a parent reads those of the
 * class the student is in now; a notice has no answer.
 */
export class AnnouncementsService {
  /** Checks the classes belong to the school, and that this author may write to them. */
  private async assertMayWriteTo(who: Who, subSchoolId: string, classIds: string[]) {
    if (classIds.length > 0) {
      const found = await db
        .select({ id: classes.id })
        .from(classes)
        .where(and(inArray(classes.id, classIds), eq(classes.subSchoolId, subSchoolId)));
      if (found.length !== classIds.length) {
        throw new AppError('NOT_FOUND', 'Classe introuvable', 404);
      }
    }
    if (who.role !== 'teacher') return;

    const own = new Set((await teacherScope(who))?.classIds ?? []);
    if (classIds.length === 0 || classIds.some((id) => !own.has(id))) {
      throw new AppError(
        'FORBIDDEN',
        "Un enseignant écrit seulement aux classes qu'il enseigne",
        403,
      );
    }
  }

  /**
   * Whom this author may write to: the classes of the school for the direction, which may also
   * write to the whole school; only the classes they teach for a teacher.
   */
  async audiences(who: Who, subSchoolId: string) {
    const own = who.role === 'teacher' ? ((await teacherScope(who))?.classIds ?? []) : null;
    if (own?.length === 0) return { wholeSchool: false, classes: [] };

    const rows = await db
      .select({ id: classes.id, name: classes.name })
      .from(classes)
      .where(and(eq(classes.subSchoolId, subSchoolId), own ? inArray(classes.id, own) : undefined))
      .orderBy(classes.name);
    return { wholeSchool: own === null, classes: rows };
  }

  async create(who: Who, subSchoolId: string, input: CreateAnnouncementDto) {
    const classIds = [...new Set(input.classIds)];
    await this.assertMayWriteTo(who, subSchoolId, classIds);

    const created = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(announcements)
        .values({ subSchoolId, authorId: who.id, title: input.title, body: input.body })
        .returning();
      if (classIds.length > 0) {
        await tx
          .insert(announcementClasses)
          .values(classIds.map((classId) => ({ announcementId: row!.id, classId })));
      }
      return row!;
    });

    await notify(() => this.recipientsOf(subSchoolId, classIds, who.id), {
      subSchoolId,
      type: 'announcement_published',
      params: { announcementId: created.id, title: created.title },
    });
    return created;
  }

  /**
   * The accounts a notice reaches: the students of the classes and their parents, and for the
   * whole school the teachers too. Never its author.
   */
  private async recipientsOf(
    subSchoolId: string,
    classIds: string[],
    authorId: string,
  ): Promise<string[]> {
    const enrolled = await db
      .selectDistinct({ studentId: enrollments.studentId })
      .from(enrollments)
      .innerJoin(classes, eq(classes.id, enrollments.classId))
      .where(
        and(
          eq(classes.subSchoolId, subSchoolId),
          isCurrentEnrollment(),
          classIds.length > 0 ? inArray(enrollments.classId, classIds) : undefined,
        ),
      );
    const studentIds = enrolled.map((row) => row.studentId);

    const ids = new Set<string>();
    if (studentIds.length > 0) {
      const parents = await db
        .select({ parentId: parentStudents.parentId })
        .from(parentStudents)
        .where(inArray(parentStudents.studentId, studentIds));
      const parentIds = [...new Set(parents.map((row) => row.parentId))];
      const accounts = await db
        .select({ id: users.id })
        .from(users)
        .where(
          or(
            and(eq(users.role, 'student'), inArray(users.studentId, studentIds)),
            parentIds.length > 0
              ? and(eq(users.role, 'parent'), inArray(users.parentId, parentIds))
              : undefined,
          ),
        );
      accounts.forEach((row) => ids.add(row.id));
    }

    if (classIds.length === 0) {
      const staff = await db
        .select({ id: users.id })
        .from(users)
        .innerJoin(teacherSchools, eq(teacherSchools.teacherId, users.teacherId))
        .where(and(eq(users.role, 'teacher'), eq(teacherSchools.subSchoolId, subSchoolId)));
      staff.forEach((row) => ids.add(row.id));
    }

    ids.delete(authorId);
    return [...ids];
  }

  /** What this account may read: the school's, and those of the classes it belongs to. */
  async list(who: Who, subSchoolId: string) {
    const visible = STAFF.includes(who.role) ? undefined : await this.visibleTo(who);

    const rows = await db
      .select({
        id: announcements.id,
        title: announcements.title,
        body: announcements.body,
        createdAt: announcements.createdAt,
        authorId: announcements.authorId,
        workerFirst: workers.firstName,
        workerLast: workers.lastName,
        teacherFirst: teachers.firstName,
        teacherLast: teachers.lastName,
      })
      .from(announcements)
      .innerJoin(users, eq(users.id, announcements.authorId))
      .leftJoin(workers, eq(workers.id, users.workerId))
      .leftJoin(teachers, eq(teachers.id, users.teacherId))
      .where(and(eq(announcements.subSchoolId, subSchoolId), visible))
      .orderBy(desc(announcements.createdAt))
      .limit(LIST_SIZE);

    const links =
      rows.length === 0
        ? []
        : await db
            .select({
              announcementId: announcementClasses.announcementId,
              id: classes.id,
              name: classes.name,
            })
            .from(announcementClasses)
            .innerJoin(classes, eq(classes.id, announcementClasses.classId))
            .where(
              inArray(
                announcementClasses.announcementId,
                rows.map((row) => row.id),
              ),
            );

    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      body: row.body,
      createdAt: row.createdAt,
      mine: row.authorId === who.id,
      author:
        `${row.workerFirst ?? row.teacherFirst ?? ''} ${row.workerLast ?? row.teacherLast ?? ''}`.trim(),
      classes: links
        .filter((link) => link.announcementId === row.id)
        .map((link) => ({ id: link.id, name: link.name })),
    }));
  }

  /** The filter of a teacher, a student or a parent: the school's, their classes', their own. */
  private async visibleTo(who: Who) {
    const classIds =
      who.role === 'teacher'
        ? ((await teacherScope(who))?.classIds ?? [])
        : ((await readableClassIds(who)) ?? []);

    const forTheSchool = notExists(
      db
        .select({ one: sql`1` })
        .from(announcementClasses)
        .where(eq(announcementClasses.announcementId, announcements.id)),
    );
    return or(
      forTheSchool,
      classIds.length > 0
        ? exists(
            db
              .select({ one: sql`1` })
              .from(announcementClasses)
              .where(
                and(
                  eq(announcementClasses.announcementId, announcements.id),
                  inArray(announcementClasses.classId, classIds),
                ),
              ),
          )
        : undefined,
      who.role === 'teacher' ? eq(announcements.authorId, who.id) : undefined,
    );
  }

  /** The author takes it back, and so does the direction. */
  async remove(who: Who, subSchoolId: string, id: string): Promise<void> {
    const [row] = await db
      .select({ authorId: announcements.authorId })
      .from(announcements)
      .where(and(eq(announcements.id, id), eq(announcements.subSchoolId, subSchoolId)));
    if (!row) throw new AppError('NOT_FOUND', 'Annonce introuvable', 404);
    if (row.authorId !== who.id && !MANAGERS.includes(who.role)) {
      throw new AppError('FORBIDDEN', "Seul l'auteur ou la direction retire une annonce", 403);
    }
    await db.delete(announcements).where(eq(announcements.id, id));
  }
}
