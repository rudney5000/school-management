import { and, eq } from 'drizzle-orm';
import { GradesService } from '@/modules/grades/grades.service';
import type {
  DocumentSignatureStrategy,
  BulletinSignDto,
} from '@/modules/signature/document-signature.schema';
import { classes, enrollments, isActiveEnrollment } from '@/db/schema';
import { db } from '@/db';
import { AppError } from '@/shared/errors/app-error';
import { assertPeriodClosed, isPeriodClosed } from '@/modules/academic-periods/period-state';

const gradesService = new GradesService();

export const bulletinSignatureStrategy: DocumentSignatureStrategy<'bulletin'> = {
  allowedSignerRoles: ['teacher', 'director', 'admin', 'super_admin'],

  async resolveScope({ subSchoolId, classId, studentId, academicPeriodId }: BulletinSignDto) {
    return {
      documentType: 'bulletin',
      documentRef: { academicPeriodId },
      subSchoolId,
      classId,
      studentId,
    };
  },

  async awaitingClosure({ documentRef }) {
    return !(await isPeriodClosed(documentRef!.academicPeriodId));
  },

  async assertReadyToSign({ classId, studentId, documentRef }) {
    await assertPeriodClosed(documentRef!.academicPeriodId);
    await gradesService.ensureBulletinCanBeSigned(
      studentId!,
      classId!,
      documentRef!.academicPeriodId,
    );
  },

  async computeContentHash({ classId, studentId, documentRef }) {
    return gradesService.computeBulletinHash(studentId!, classId!, documentRef!.academicPeriodId);
  },

  async resolveBatchTargets(batchParams) {
    const [ofTheSchool] = await db
      .select({ id: classes.id })
      .from(classes)
      .where(
        and(
          eq(classes.id, batchParams.classId!),
          eq(classes.subSchoolId, batchParams.subSchoolId!),
        ),
      );
    if (!ofTheSchool) throw new AppError('FORBIDDEN', 'Accès refusé à cette classe', 403);

    const classEnrollments = await db
      .select({ studentId: enrollments.studentId })
      .from(enrollments)
      .where(and(eq(enrollments.classId, batchParams.classId!), isActiveEnrollment()));

    return classEnrollments.map((e) => ({
      subSchoolId: batchParams.subSchoolId!,
      classId: batchParams.classId!,
      academicPeriodId: batchParams.academicPeriodId!,
      studentId: e.studentId,
    }));
  },
};
