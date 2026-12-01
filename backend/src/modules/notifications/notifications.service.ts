import { and, count, desc, eq, inArray, isNull, or } from 'drizzle-orm';
import { db } from '@/db';
import { notifications, parentStudents, users, workers } from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';

type NewNotification = Pick<typeof notifications.$inferInsert, 'subSchoolId' | 'type' | 'params'>;

const LIST_SIZE = 30;

/** The accounts of a school that answer families: its heads, secretaries and admins. */
export async function documentStaffOf(subSchoolId: string): Promise<string[]> {
  const rows = await db
    .select({ id: users.id })
    .from(users)
    .innerJoin(workers, eq(workers.id, users.workerId))
    .where(
      and(
        eq(workers.subSchoolId, subSchoolId),
        inArray(users.role, ['director', 'secretary', 'admin']),
      ),
    );
  return rows.map((row) => row.id);
}

/** The directors of a school: whoever decides the requests that wait for them. */
export async function directorsOf(subSchoolId: string): Promise<string[]> {
  const rows = await db
    .select({ id: users.id })
    .from(users)
    .innerJoin(workers, eq(workers.id, users.workerId))
    .where(and(eq(workers.subSchoolId, subSchoolId), eq(users.role, 'director')));
  return rows.map((row) => row.id);
}

/** Who handles the reports of a school: its director and its administrators. */
export async function reportHandlersOf(subSchoolId: string): Promise<string[]> {
  const rows = await db
    .select({ id: users.id })
    .from(users)
    .innerJoin(workers, eq(workers.id, users.workerId))
    .where(and(eq(workers.subSchoolId, subSchoolId), inArray(users.role, ['director', 'admin'])));
  return rows.map((row) => row.id);
}

/** The accounts that follow a student: their own and their parents'. */
export async function familyOf(studentId: string): Promise<string[]> {
  const links = await db
    .select({ parentId: parentStudents.parentId })
    .from(parentStudents)
    .where(eq(parentStudents.studentId, studentId));
  const parentIds = links.map((link) => link.parentId);
  const rows = await db
    .select({ id: users.id })
    .from(users)
    .where(
      or(
        and(eq(users.role, 'student'), eq(users.studentId, studentId)),
        parentIds.length
          ? and(eq(users.role, 'parent'), inArray(users.parentId, parentIds))
          : undefined,
      ),
    );
  return rows.map((row) => row.id);
}

/**
 * Writes the same notification for several accounts. What it reports has
 * already happened, so a failure here is logged and never undoes it.
 */
export async function notify(
  recipients: () => Promise<string[]>,
  notification: NewNotification,
): Promise<void> {
  try {
    const userIds = await recipients();
    if (userIds.length === 0) return;
    await db.insert(notifications).values(userIds.map((userId) => ({ ...notification, userId })));
  } catch (error) {
    console.error('Notification not written', error);
  }
}

export class NotificationsService {
  /** The latest notifications of an account, and how many it has not read. */
  async inbox(userId: string) {
    const items = await db
      .select({
        id: notifications.id,
        type: notifications.type,
        params: notifications.params,
        subSchoolId: notifications.subSchoolId,
        readAt: notifications.readAt,
        createdAt: notifications.createdAt,
      })
      .from(notifications)
      .where(eq(notifications.userId, userId))
      .orderBy(desc(notifications.createdAt))
      .limit(LIST_SIZE);
    const [unread] = await db
      .select({ total: count() })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));

    return { unread: unread?.total ?? 0, items };
  }

  async markRead(userId: string, id: string): Promise<void> {
    const [updated] = await db
      .update(notifications)
      .set({ readAt: new Date() })
      // Someone else's reads as not found.
      .where(and(eq(notifications.id, id), eq(notifications.userId, userId)))
      .returning({ id: notifications.id });
    if (!updated) throw new AppError('NOT_FOUND', 'Notification introuvable', 404);
  }

  async markAllRead(userId: string): Promise<void> {
    await db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
  }
}
