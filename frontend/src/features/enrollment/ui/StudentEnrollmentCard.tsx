import { useState } from 'react';
import { FileCheck2 } from 'lucide-react';
import { useStudentEnrollment } from '@entities/enrollment';
import { useIssuedDocuments } from '@entities/issued-document';
import { Badge, Button, Spinner } from '@shared/ui';
import ResizableDrawer from '@shared/ui/custom-drawer/resizable-drawer';
import { EnrollmentDocumentsPanel } from '@features/enrollment';
import { CreateEnrollmentForm } from '@features/enrollment';
import { useTranslation } from '@shared/lib';

interface StudentEnrollmentCardProps {
  studentId: string;
  subSchoolId: string;
  readOnly?: boolean;
}

export function StudentEnrollmentCard({
  studentId,
  subSchoolId,
  readOnly = false,
}: StudentEnrollmentCardProps) {
  const { t } = useTranslation();
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const { enrollment, isLoading } = useStudentEnrollment(studentId);
  const { data: enrollmentDocuments = [] } = useIssuedDocuments(subSchoolId, {
    documentType: 'enrollment',
    subjectId: studentId,
  });

  if (isLoading) {
    return (
      <div className="text-sm text-muted-foreground">
        <Spinner />
        {t('dashboard.enrollment.students.loading')}
      </div>
    );
  }

  const isSigned = enrollmentDocuments.some(
    (doc) => doc.status === 'issued' && doc.payload.enrollment?.id === enrollment?.id,
  );

  return (
    <div className="rounded-2xl bg-white border border-zinc-100/80 shadow-[0_1px_3px_rgba(0,0,0,0.04),0_4px_12px_rgba(23,85,236,0.04)] p-4">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <FileCheck2 className="h-4 w-4 text-[#1755EC]" />
          <h4 className="text-sm font-semibold text-zinc-900">
            {t('dashboard.enrollment.students.title')}
          </h4>
        </div>
        {enrollment ? (
          <Badge variant={isSigned ? 'success' : 'outline'}>
            {isSigned
              ? t('dashboard.enrollment.students.signed')
              : enrollment.status === 'complete'
                ? t('dashboard.enrollment.students.complete')
                : t('dashboard.enrollment.students.draft')}
          </Badge>
        ) : (
          <Badge variant="outline">{t('dashboard.enrollment.students.none')}</Badge>
        )}
      </div>

      {!readOnly &&
        (enrollment ? (
          <Button
            size="sm"
            variant="outline"
            className="w-full"
            onClick={() => setIsDrawerOpen(true)}
          >
            {t('dashboard.enrollment.students.manageDocuments')}
          </Button>
        ) : (
          <CreateEnrollmentForm studentId={studentId} subSchoolId={subSchoolId} />
        ))}

      {!readOnly && (
        <ResizableDrawer
          storageKey="enrollment-dossier"
          defaultWidth={560}
          isOpen={isDrawerOpen}
          handleOpen={() => setIsDrawerOpen(!isDrawerOpen)}
          drawerTitle={t('dashboard.enrollment.students.drawerTitle')}
          drawerDescription={t('dashboard.enrollment.students.drawerDescription')}
        >
          {enrollment && (
            <EnrollmentDocumentsPanel
              enrollmentId={enrollment.id}
              subSchoolId={subSchoolId}
              studentId={studentId}
            />
          )}
        </ResizableDrawer>
      )}
    </div>
  );
}
