import { useParams } from '@tanstack/react-router';
import { useTranslation } from '@shared/lib';
import { useExams } from '@entities/exams';
import { useMyStudent } from '@entities/student';
import { Spinner } from '@shared/ui';
import { ChildResults } from '@/pages/exams/ui/ChildResults';
import { ReadOnlyExamsTable } from '@/pages/exams/ui/ReadOnlyExamsTable';
import { ReportCardLayout } from '@/pages/exams/ui/ReportCardLayout';

/** What a student sees of the exams: their own results and the exams to come, to read only. */
export function StudentReportCard() {
  const { subSchoolId } = useParams({ strict: false });
  const { t } = useTranslation();
  const { data: student, isLoading } = useMyStudent(subSchoolId);
  const { data: exams, isLoading: examsLoading, isError: examsError } = useExams(subSchoolId);

  return (
    <ReportCardLayout
      title={t('dashboard.exams.reportCard.studentTitle')}
      description={t('dashboard.exams.reportCard.studentDescription')}
      results={
        isLoading ? (
          <div className="py-16 text-center text-sm text-muted-foreground">
            <Spinner />
            {t('dashboard.exams.reportCard.loading')}
          </div>
        ) : !student ? (
          <div className="py-16 text-center text-sm text-muted-foreground">
            {t('dashboard.exams.reportCard.empty')}
          </div>
        ) : (
          <ChildResults student={student} subSchoolId={subSchoolId!} />
        )
      }
      upcoming={<ReadOnlyExamsTable data={exams} isLoading={examsLoading} isError={examsError} />}
    />
  );
}
