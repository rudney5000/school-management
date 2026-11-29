import { and, desc, eq, inArray } from 'drizzle-orm';
import { DocumentError, type DocumentTypeKey } from '@school-hub/documents';
import { db } from '@/db';
import { documentTemplates, issuedDocuments, parentStudents, students, users } from '@/db/schema';
import { getDocuments } from './documents.module';

/** What a student or a parent sees: never the frozen payload, which holds more. */
export interface FamilyDocument {
  id: string;
  number: string;
  documentType: DocumentTypeKey;
  /** The name of the template it was made from. */
  title: string;
  studentName: string;
  issuedAt: Date;
}

/**
 * The students an account speaks for, read from the database rather than the
 * token, so a link removed by the school takes effect at once.
 */
export async function studentIdsOf(userId: string): Promise<string[]> {
  const [user] = await db
    .select({ role: users.role, studentId: users.studentId, parentId: users.parentId })
    .from(users)
    .where(eq(users.id, userId));

  if (user?.role === 'student') return user.studentId ? [user.studentId] : [];
  if (user?.role !== 'parent' || !user.parentId) return [];

  const links = await db
    .select({ studentId: parentStudents.studentId })
    .from(parentStudents)
    .where(eq(parentStudents.parentId, user.parentId));
  return links.map((link) => link.studentId);
}

/** The valid documents attached to the account's students, newest first. */
async function visibleDocuments(userId: string, documentId?: string) {
  const studentIds = await studentIdsOf(userId);
  if (studentIds.length === 0) return [];

  return db
    .select({
      id: issuedDocuments.id,
      schoolId: issuedDocuments.schoolId,
      number: issuedDocuments.number,
      documentType: issuedDocuments.documentType,
      title: documentTemplates.name,
      firstName: students.firstName,
      lastName: students.lastName,
      issuedAt: issuedDocuments.issuedAt,
    })
    .from(issuedDocuments)
    .innerJoin(documentTemplates, eq(documentTemplates.id, issuedDocuments.templateId))
    .innerJoin(students, eq(students.id, issuedDocuments.subjectId))
    .where(
      and(
        eq(issuedDocuments.subjectType, 'student'),
        inArray(issuedDocuments.subjectId, studentIds),
        eq(issuedDocuments.status, 'issued'),
        documentId ? eq(issuedDocuments.id, documentId) : undefined,
      ),
    )
    .orderBy(desc(issuedDocuments.issuedAt));
}

export class FamilyDocumentsService {
  async list(userId: string): Promise<FamilyDocument[]> {
    const rows = await visibleDocuments(userId);
    return rows.map(({ schoolId: _schoolId, firstName, lastName, ...document }) => ({
      ...document,
      studentName: `${firstName} ${lastName}`,
    }));
  }

  async download(userId: string, documentId: string) {
    const [owned] = await visibleDocuments(userId, documentId);
    // Same answer for "does not exist" and "belongs to someone else".
    if (!owned) throw new DocumentError('NOT_FOUND', `Document ${documentId} not found`);

    return getDocuments().issuing.download({ userId, schoolId: owned.schoolId }, owned.id);
  }
}
