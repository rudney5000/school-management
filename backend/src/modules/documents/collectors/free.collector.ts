import { and, eq } from 'drizzle-orm';
import type { Collector } from '@school-hub/documents';
import { db } from '@/db';
import { students } from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';
import { schoolIdentity } from './school-identity';

/**
 * A free document only needs its school: its text and field values come from
 * the template and from the person issuing. The student it may be attached to
 * is not printed, but decides who can download it, so it is checked.
 */
export class FreeDocumentCollector implements Collector<{ studentId?: string }> {
  async collect(params: { studentId?: string }, ctx: { subSchoolId: string }) {
    const school = await schoolIdentity(ctx.subSchoolId);
    if (!school) throw new AppError('NOT_FOUND', 'École introuvable', 404);

    if (params.studentId) {
      const [student] = await db
        .select({ id: students.id })
        .from(students)
        .where(and(eq(students.id, params.studentId), eq(students.subSchoolId, ctx.subSchoolId)));
      if (!student) throw new AppError('NOT_FOUND', 'Élève introuvable', 404);
    }

    return { school, fields: {} };
  }
}
