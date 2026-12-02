import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, or } from 'drizzle-orm';
import { DocumentError, type DocumentTypeKey } from '@school-hub/documents';
import { db } from '@/db';
import {
  academicPeriods,
  documentRequestableTemplates,
  documentRequests,
  documentTemplates,
  enrollments,
  grades,
  issuedDocuments,
  students,
  subSchools,
} from '@/db/schema';
import { assertDocumentsWrittenHere } from '@/lib/sync/direct-edit';
import { AppError } from '@/shared/errors/app-error';
import { assertPeriodClosed } from '@/modules/academic-periods/period-state';
import { studentIdsOf } from '@/modules/documents/family-documents.service';
import { documentStaffOf, familyOf, notify } from '@/modules/notifications/notifications.service';

export type RequestStatus = (typeof documentRequests.$inferSelect)['status'];

/** The documents a family may ask for; the others are the school's own business. */
const REQUESTABLE_TYPES: DocumentTypeKey[] = ['bulletin', 'free'];

/** How long a request stays reserved to whoever started issuing its document. */
const CLAIM_MS = 5 * 60 * 1000;

const notFound = (what: string) => new AppError('NOT_FOUND', `${what} introuvable`, 404);
const alreadyHandled = () =>
  new AppError('CONFLICT', 'Cette demande a déjà été traitée ou est en cours', 409);

/** Pending and nobody issuing its document right now. */
const open = (id: string) =>
  and(
    eq(documentRequests.id, id),
    eq(documentRequests.status, 'pending'),
    or(
      isNull(documentRequests.claimedAt),
      lt(documentRequests.claimedAt, new Date(Date.now() - CLAIM_MS)),
    ),
  );

/** The templates a sub-school can use: its own and its group's, published and live. */
async function templatesOf(subSchoolId: string) {
  const rows = await db
    .select({
      id: documentTemplates.id,
      name: documentTemplates.name,
      documentType: documentTemplates.documentType,
      requestable: documentRequestableTemplates.templateId,
    })
    .from(documentTemplates)
    .innerJoin(
      subSchools,
      and(eq(subSchools.schoolId, documentTemplates.schoolId), eq(subSchools.id, subSchoolId)),
    )
    .leftJoin(
      documentRequestableTemplates,
      and(
        eq(documentRequestableTemplates.templateId, documentTemplates.id),
        eq(documentRequestableTemplates.subSchoolId, subSchoolId),
      ),
    )
    .where(
      and(
        or(isNull(documentTemplates.subSchoolId), eq(documentTemplates.subSchoolId, subSchoolId)),
        isNotNull(documentTemplates.activeVersion),
        isNull(documentTemplates.archivedAt),
        inArray(documentTemplates.documentType, REQUESTABLE_TYPES),
      ),
    )
    .orderBy(asc(documentTemplates.name));
  return rows.map((row) => ({ ...row, requestable: row.requestable !== null }));
}

/** The students an account speaks for, with their names and school. */
async function childrenOf(userId: string) {
  const ids = await studentIdsOf(userId);
  if (ids.length === 0) return [];
  return db
    .select({
      id: students.id,
      firstName: students.firstName,
      lastName: students.lastName,
      subSchoolId: students.subSchoolId,
    })
    .from(students)
    .where(inArray(students.id, ids))
    .orderBy(asc(students.firstName));
}

/** The requests matching a condition, with the names the screens show. Newest first. */
async function describe(where: ReturnType<typeof and>) {
  return db
    .select({
      id: documentRequests.id,
      studentId: documentRequests.studentId,
      firstName: students.firstName,
      lastName: students.lastName,
      templateId: documentRequests.templateId,
      title: documentTemplates.name,
      documentType: documentTemplates.documentType,
      academicPeriodId: documentRequests.academicPeriodId,
      periodName: academicPeriods.name,
      note: documentRequests.note,
      status: documentRequests.status,
      createdAt: documentRequests.createdAt,
      handledAt: documentRequests.handledAt,
      rejectionReason: documentRequests.rejectionReason,
      issuedDocumentId: documentRequests.issuedDocumentId,
      documentStatus: issuedDocuments.status,
      number: issuedDocuments.number,
    })
    .from(documentRequests)
    .innerJoin(students, eq(students.id, documentRequests.studentId))
    .innerJoin(documentTemplates, eq(documentTemplates.id, documentRequests.templateId))
    .leftJoin(academicPeriods, eq(academicPeriods.id, documentRequests.academicPeriodId))
    .leftJoin(issuedDocuments, eq(issuedDocuments.id, documentRequests.issuedDocumentId))
    .where(where)
    .orderBy(desc(documentRequests.createdAt))
    .limit(200);
}

type Described = Awaited<ReturnType<typeof describe>>[number];

function present(request: Described) {
  const { firstName, lastName, issuedDocumentId, documentStatus, number, ...row } = request;
  const valid = documentStatus === 'issued';
  return {
    ...row,
    studentName: `${firstName} ${lastName}`,
    /** The document to download; null once revoked. */
    documentId: valid ? issuedDocumentId : null,
    documentNumber: valid ? number : null,
  };
}

/** The class of a student in a period: where their grades are, else where they are enrolled. */
async function classOf(studentId: string, academicPeriodId: string | null) {
  if (!academicPeriodId) return null;
  const [graded] = await db
    .select({ classId: grades.classId })
    .from(grades)
    .where(and(eq(grades.studentId, studentId), eq(grades.academicPeriodId, academicPeriodId)))
    .limit(1);
  if (graded) return graded.classId;
  const [enrolled] = await db
    .select({ classId: enrollments.classId })
    .from(enrollments)
    .where(eq(enrollments.studentId, studentId))
    .limit(1);
  return enrolled?.classId ?? null;
}

/** Tells the school of a new request, or the family of its answer. */
export async function announce(
  id: string,
  type: 'document_requested' | 'document_ready' | 'document_refused',
) {
  const [row] = await db
    .select({
      subSchoolId: documentRequests.subSchoolId,
      studentId: documentRequests.studentId,
      firstName: students.firstName,
      lastName: students.lastName,
      title: documentTemplates.name,
      reason: documentRequests.rejectionReason,
    })
    .from(documentRequests)
    .innerJoin(students, eq(students.id, documentRequests.studentId))
    .innerJoin(documentTemplates, eq(documentTemplates.id, documentRequests.templateId))
    .where(eq(documentRequests.id, id));
  if (!row) return;

  await notify(
    () =>
      type === 'document_requested' ? documentStaffOf(row.subSchoolId) : familyOf(row.studentId),
    {
      subSchoolId: row.subSchoolId,
      type,
      params: {
        studentName: `${row.firstName} ${row.lastName}`,
        title: row.title,
        ...(row.reason && { reason: row.reason }),
      },
    },
  );
}

export class DocumentRequestsService {
  /** What the account may ask for, one entry per student it speaks for. */
  async options(userId: string) {
    const children = await childrenOf(userId);
    return Promise.all(
      children.map(async (child) => {
        const templates = (await templatesOf(child.subSchoolId)).filter((t) => t.requestable);
        const periods = await db
          .select({ id: academicPeriods.id, name: academicPeriods.name })
          .from(academicPeriods)
          // Only a closed period has an official report card to ask for (ADR-010 D5).
          .where(
            and(
              eq(academicPeriods.subSchoolId, child.subSchoolId),
              isNotNull(academicPeriods.closedAt),
            ),
          )
          .orderBy(asc(academicPeriods.startDate));
        return {
          studentId: child.id,
          studentName: `${child.firstName} ${child.lastName}`,
          templates: templates.map(({ requestable: _requestable, ...template }) => template),
          periods,
        };
      }),
    );
  }

  async create(
    userId: string,
    input: { studentId: string; templateId: string; academicPeriodId?: string; note?: string },
  ) {
    const child = (await childrenOf(userId)).find((c) => c.id === input.studentId);
    if (!child) throw notFound('Élève');
    const template = (await templatesOf(child.subSchoolId)).find(
      (t) => t.id === input.templateId && t.requestable,
    );
    if (!template) throw notFound('Modèle');

    let academicPeriodId: string | null = null;
    if (template.documentType === 'bulletin') {
      if (!input.academicPeriodId) {
        throw new AppError('BAD_REQUEST', 'Choisissez la période du bulletin', 400);
      }
      const [period] = await db
        .select({ id: academicPeriods.id })
        .from(academicPeriods)
        .where(
          and(
            eq(academicPeriods.id, input.academicPeriodId),
            eq(academicPeriods.subSchoolId, child.subSchoolId),
          ),
        );
      if (!period) throw notFound('Période');
      // A family only receives what is official (ADR-010 D5).
      await assertPeriodClosed(period.id);
      academicPeriodId = period.id;
    }

    const [created] = await db
      .insert(documentRequests)
      .values({
        subSchoolId: child.subSchoolId,
        studentId: child.id,
        templateId: template.id,
        academicPeriodId,
        note: input.note || null,
        requestedBy: userId,
      })
      // The index of pending requests: the same document is already waiting.
      .onConflictDoNothing()
      .returning({ id: documentRequests.id });
    if (!created) throw new AppError('CONFLICT', 'Cette demande est déjà en attente', 409);
    await announce(created.id, 'document_requested');
    return created;
  }

  async listMine(userId: string) {
    const ids = await studentIdsOf(userId);
    if (ids.length === 0) return [];
    return (await describe(and(inArray(documentRequests.studentId, ids)))).map(present);
  }

  async cancel(userId: string, id: string) {
    const ids = await studentIdsOf(userId);
    const [owned] = ids.length
      ? await db
          .select({ id: documentRequests.id })
          .from(documentRequests)
          .where(and(eq(documentRequests.id, id), inArray(documentRequests.studentId, ids)))
      : [];
    if (!owned) throw notFound('Demande');

    const [cancelled] = await db
      .update(documentRequests)
      .set({ status: 'cancelled', handledBy: userId, handledAt: new Date() })
      .where(open(id))
      .returning({ id: documentRequests.id });
    if (!cancelled) throw alreadyHandled();
  }

  async list(subSchoolId: string, status?: RequestStatus) {
    const rows = await describe(
      and(
        eq(documentRequests.subSchoolId, subSchoolId),
        status ? eq(documentRequests.status, status) : undefined,
      ),
    );
    return Promise.all(
      rows.map(async (row) => ({
        ...present(row),
        /** Needed to issue a report card. */
        classId:
          row.documentType === 'bulletin'
            ? await classOf(row.studentId, row.academicPeriodId)
            : null,
      })),
    );
  }

  /** The school of a request, to check that the caller may act on it. */
  async find(id: string) {
    const [row] = await db.select().from(documentRequests).where(eq(documentRequests.id, id));
    return row ?? null;
  }

  async reject(userId: string, id: string, reason: string) {
    // Answered where the campus's server is, like issuing (ADR-011).
    const existing = await this.find(id);
    if (existing) await assertDocumentsWrittenHere(existing.subSchoolId);
    const [rejected] = await db
      .update(documentRequests)
      .set({
        status: 'rejected',
        rejectionReason: reason,
        handledBy: userId,
        handledAt: new Date(),
      })
      .where(open(id))
      .returning({ id: documentRequests.id });
    if (!rejected) throw alreadyHandled();
    await announce(id, 'document_refused');
  }

  async requestableTemplates(subSchoolId: string) {
    return templatesOf(subSchoolId);
  }

  async setRequestable(subSchoolId: string, templateId: string, requestable: boolean) {
    if (!(await templatesOf(subSchoolId)).some((t) => t.id === templateId)) {
      throw notFound('Modèle');
    }
    if (requestable) {
      await db
        .insert(documentRequestableTemplates)
        .values({ subSchoolId, templateId })
        .onConflictDoNothing();
      return;
    }
    await db
      .delete(documentRequestableTemplates)
      .where(
        and(
          eq(documentRequestableTemplates.subSchoolId, subSchoolId),
          eq(documentRequestableTemplates.templateId, templateId),
        ),
      );
  }

  /**
   * Issues the document that answers a request. The request is reserved first,
   * checked against what is about to be issued, and closed with the document;
   * a failure frees it.
   */
  async answer<T extends { id: string }>(
    userId: string,
    id: string,
    issuing: {
      subSchoolId: string;
      type: DocumentTypeKey;
      templateId?: string;
      params: Record<string, unknown>;
    },
    issue: () => Promise<T>,
  ): Promise<T> {
    const [claimed] = await db
      .update(documentRequests)
      .set({ claimedAt: new Date() })
      .where(and(open(id), eq(documentRequests.subSchoolId, issuing.subSchoolId)))
      .returning();
    if (!claimed) {
      const existing = await this.find(id);
      if (existing?.subSchoolId !== issuing.subSchoolId) throw notFound('Demande');
      throw alreadyHandled();
    }

    const free = async () => {
      await db.update(documentRequests).set({ claimedAt: null }).where(eq(documentRequests.id, id));
    };

    let document: T;
    try {
      const [template] = await db
        .select({ documentType: documentTemplates.documentType })
        .from(documentTemplates)
        .where(eq(documentTemplates.id, claimed.templateId));
      const matches =
        template?.documentType === issuing.type &&
        issuing.params.studentId === claimed.studentId &&
        (!claimed.academicPeriodId ||
          issuing.params.academicPeriodId === claimed.academicPeriodId) &&
        // A free document is made from the template asked for.
        (issuing.type !== 'free' || issuing.templateId === claimed.templateId);
      if (!matches) {
        throw new DocumentError('INVALID_PARAMS', 'This document does not answer the request');
      }
      document = await issue();
    } catch (error) {
      await free();
      throw error;
    }

    await db
      .update(documentRequests)
      .set({
        status: 'issued',
        issuedDocumentId: document.id,
        handledBy: userId,
        handledAt: new Date(),
        claimedAt: null,
      })
      .where(eq(documentRequests.id, id));
    await announce(id, 'document_ready');
    return document;
  }
}
