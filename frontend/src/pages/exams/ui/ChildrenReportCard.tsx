import { useParams } from '@tanstack/react-router';
import { useTranslation } from '@shared/lib';
import { useMyChildren } from '@entities/student';
import { Spinner } from '@shared/ui';
import { ChildResults } from '@/pages/exams/ui/ChildResults';
import { ChildrenExamsTable } from '@/pages/exams/ui/ChildrenExamsTable';
import { ReportCardLayout } from '@/pages/exams/ui/ReportCardLayout';

export function ChildrenReportCard() {
  const { subSchoolId } = useParams({ strict: false });
  const { t } = useTranslation();
  const { data: children, isLoading } = useMyChildren(subSchoolId!);

  return (
    <ReportCardLayout
      title={t('dashboard.exams.reportCard.title')}
      description={t('dashboard.exams.reportCard.description')}
      results={
        isLoading ? (
          <div className="py-16 text-center text-sm text-muted-foreground">
            <Spinner />
            {t('dashboard.exams.reportCard.loading')}
          </div>
        ) : !children || children.length === 0 ? (
          <div className="py-16 text-center text-sm text-muted-foreground">
            {t('dashboard.exams.reportCard.noChildren')}
          </div>
        ) : (
          <div className="space-y-6">
            {children.map((child) => (
              <ChildResults key={child.id} student={child} subSchoolId={subSchoolId!} />
            ))}
          </div>
        )
      }
      upcoming={<ChildrenExamsTable />}
    />
  );
}
