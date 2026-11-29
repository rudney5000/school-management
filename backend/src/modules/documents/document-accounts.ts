import { eq, inArray } from 'drizzle-orm';
import type { IssuedDocument } from '@school-hub/documents';
import { db } from '@/db';
import { teachers, users, workers } from '@/db/schema';

/** An account as the staff reads it in the history of a document. */
export interface DocumentAccount {
  name: string;
  /** The role the account holds today. */
  role: string;
  /** The name on the staff record, empty for an account that has none. */
  staffName: string;
}

export async function accountsOf(ids: string[]): Promise<Map<string, DocumentAccount>> {
  if (ids.length === 0) return new Map();

  const rows = await db
    .select({
      id: users.id,
      role: users.role,
      email: users.email,
      username: users.username,
      workerFirstName: workers.firstName,
      workerLastName: workers.lastName,
      teacherFirstName: teachers.firstName,
      teacherLastName: teachers.lastName,
    })
    .from(users)
    .leftJoin(workers, eq(workers.id, users.workerId))
    .leftJoin(teachers, eq(teachers.id, users.teacherId))
    .where(inArray(users.id, ids));

  return new Map(
    rows.map((row) => {
      const firstName = row.workerFirstName ?? row.teacherFirstName;
      const lastName = row.workerLastName ?? row.teacherLastName;
      // A platform account has no staff record to take a name from.
      const name = firstName ? `${firstName} ${lastName}` : (row.email ?? row.username ?? '');
      const staffName = firstName ? name : '';
      return [row.id, { name, role: row.role, staffName }];
    }),
  );
}

/** Adds to each document who issued it and who revoked it, for the staff only. */
export async function withAccounts(documents: IssuedDocument[]) {
  const ids = documents.flatMap((d) => [d.issuedBy, ...(d.revokedBy ? [d.revokedBy] : [])]);
  const accounts = await accountsOf([...new Set(ids)]);

  const shown = (id: string | null) => {
    const account = id ? accounts.get(id) : undefined;
    return account ? { name: account.name, role: account.role } : null;
  };

  return documents.map((document) => ({
    ...document,
    issuedByAccount: shown(document.issuedBy),
    revokedByAccount: shown(document.revokedBy),
  }));
}
