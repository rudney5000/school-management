import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import {
  academicPeriods,
  certificates,
  classes,
  enrollments,
  grades,
  payments,
  students,
  teacherSchools,
  users,
} from '@/db/schema';
import { studentIdsOf } from '@/modules/documents/family-documents.service';
import { AppError } from '@/shared/errors/app-error';
import { asyncHandler } from '@/shared/utils/async-handler';
import { assertSubSchoolAllowed } from '@/shared/utils/resolvers/subSchoolId/subSchool.resolver';
import type { DocumentType } from '@/modules/signature/document-signature.schema';

type Query = Record<string, string>;

const refused = () => new AppError('FORBIDDEN', 'Accès refusé à ce document', 403);
const found = (rows: unknown[]) => rows.length > 0;

/**
 * Whether the ids of a request describe one document of one school. Each is
 * checked against the others: naming your own child with someone else's
 * document must not work.
 */
const belongsTogether: Record<DocumentType, (query: Query) => Promise<boolean>> = {
  bulletin: async ({ subSchoolId, classId, academicPeriodId, studentId }) => {
    const ofTheSchool = await db
      .select({ id: classes.id })
      .from(classes)
      .innerJoin(academicPeriods, eq(academicPeriods.subSchoolId, classes.subSchoolId))
      .where(
        and(
          eq(classes.id, classId!),
          eq(classes.subSchoolId, subSchoolId!),
          eq(academicPeriods.id, academicPeriodId!),
        ),
      );
    if (!found(ofTheSchool)) return false;
    // The student is of that class: enrolled in it, or graded there.
    const enrolled = await db
      .select({ id: enrollments.id })
      .from(enrollments)
      .where(and(eq(enrollments.studentId, studentId!), eq(enrollments.classId, classId!)));
    if (found(enrolled)) return true;
    return found(
      await db
        .select({ id: grades.id })
        .from(grades)
        .where(and(eq(grades.studentId, studentId!), eq(grades.classId, classId!)))
        .limit(1),
    );
  },
  enrollment: async ({ enrollmentId, studentId }) =>
    found(
      await db
        .select({ id: enrollments.id })
        .from(enrollments)
        .where(and(eq(enrollments.id, enrollmentId!), eq(enrollments.studentId, studentId!))),
    ),
  certificate: async ({ certificateId, studentId, subSchoolId }) =>
    found(
      await db
        .select({ id: certificates.id })
        .from(certificates)
        .where(
          and(
            eq(certificates.id, certificateId!),
            eq(certificates.studentId, studentId!),
            eq(certificates.subSchoolId, subSchoolId!),
          ),
        ),
    ),
  payment_receipt: async ({ paymentId, studentId }) =>
    found(
      await db
        .select({ id: payments.id })
        .from(payments)
        .where(and(eq(payments.id, paymentId!), eq(payments.studentId, studentId!))),
    ),
  teacher_contract: async ({ teacherId, subSchoolId }) =>
    found(
      await db
        .select({ id: teacherSchools.teacherId })
        .from(teacherSchools)
        .where(
          and(
            eq(teacherSchools.teacherId, teacherId!),
            eq(teacherSchools.subSchoolId, subSchoolId!),
          ),
        ),
    ),
};

/**
 * Who may read a signed document, know whether it is signed, or sign it:
 * students and parents their own only, a teacher no contract but theirs, and
 * everyone else only within their school. Goes after `validate`, which checks
 * the ids.
 */
export const restrictToDocument = (documentType: DocumentType) =>
  asyncHandler(async (req, _res, next) => {
    const user = req.user!;
    // A read names the document in its query, a signature in its body.
    const query = (req.method === 'GET' ? req.query : req.body) as unknown as Query & {
      preview?: boolean;
    };
    const { subSchoolId, studentId } = query;
    const family = user.role === 'student' || user.role === 'parent';

    if (family) {
      // Read from the database, so a link removed by the school takes effect at once.
      if (!studentId || !(await studentIdsOf(user.id)).includes(studentId)) throw refused();
      // A preview shows what nobody has signed yet.
      if (query.preview) throw refused();
    } else {
      await assertSubSchoolAllowed(req, subSchoolId!);
    }

    if (documentType !== 'teacher_contract') {
      const [student] = await db
        .select({ id: students.id })
        .from(students)
        .where(and(eq(students.id, studentId!), eq(students.subSchoolId, subSchoolId!)));
      if (!student) throw refused();
    } else if (user.role === 'teacher') {
      const [account] = await db
        .select({ teacherId: users.teacherId })
        .from(users)
        .where(eq(users.id, user.id));
      if (account?.teacherId !== query.teacherId) throw refused();
    }

    if (!(await belongsTogether[documentType](query))) throw refused();
    next();
  });
