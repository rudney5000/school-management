import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { parentStudents } from '@/db/schema/parents';
import { users } from '@/db/schema/users';

/**
 * The students whose records this account may read: a student reads their own, a parent
 * their children's. `null` for everyone else, who read by the role they hold (staff, a
 * teacher...), not by who they are.
 */
export async function readableStudentIds(user: {
  id: string;
  role: string;
}): Promise<string[] | null> {
  if (user.role !== 'student' && user.role !== 'parent') return null;

  const [account] = await db
    .select({ studentId: users.studentId, parentId: users.parentId })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);

  if (user.role === 'student') return account?.studentId ? [account.studentId] : [];

  if (!account?.parentId) return [];
  const links = await db
    .select({ studentId: parentStudents.studentId })
    .from(parentStudents)
    .where(eq(parentStudents.parentId, account.parentId));
  return links.map((l) => l.studentId);
}
