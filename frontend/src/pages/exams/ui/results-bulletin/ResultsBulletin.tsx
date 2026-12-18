import { PenLine } from 'lucide-react';
import { useTranslation } from '@shared/lib';
import { Alert, AlertDescription, Button, Spinner } from '@/shared/ui';
import { useResultsBulletin } from './model/useResultsBulletin';
import { ResultsFilterBar } from './ResultsFilterBar';
import { ResultsStatsCards } from './ResultsStatsCards';
import { ResultsTable } from './ResultsTable';
import { useAppSelector } from '@shared/store/hooks';
import { selectRole } from '@features/auth/model/selectors';

/** Who may sign a report card; the server decides by the delegation of its template. */
const SIGNING_ROLES = ['director', 'admin', 'secretary', 'super_admin'];
export function ResultsBulletin() {
  const { t } = useTranslation();
  const resultsLabels = {
    pdfUnavailable: t('dashboard.exams.results.pdfUnavailable'),
    preview: t('dashboard.exams.results.preview'),
    download: t('dashboard.exams.results.download'),
    sign: t('dashboard.exams.results.sign'),
    reSign: t('dashboard.exams.results.reSign'),
    notSigned: t('dashboard.exams.results.notSigned'),
    provisional: t('dashboard.exams.results.provisional'),
    provisionalHint: t('dashboard.exams.results.provisionalHint'),
  };
  const {
    classes,
    academicPeriods,
    selectedClassId,
    setSelectedClassId,
    selectedPeriod,
    setSelectedPeriod,
    sortBy,
    setSortBy,
    sortedResults,
    classStats,
    canGeneratePdf,
    periodClosed,
    gradesLoading,
    scale,
    handleOpenPdf,
    handleDownloadPdf,
    isOpeningPdfForStudent,
    isDownloadingPdfForStudent,
    handleSignStudent,
    handleSignClass,
    isSigning,
    isSigningClass,
    hasUnissued,
    isPeriodSelected,
  } = useResultsBulletin();

  const userRole = useAppSelector(selectRole);
  const canSign = !!userRole && SIGNING_ROLES.includes(userRole);

  if (gradesLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-muted-foreground">
          <Spinner />
          {t('dashboard.exams.gradeEntry.loading')}
        </div>
      </div>
    );
  }

  // Results mean nothing without the scale that reads them.
  if (!scale) {
    return <p className="text-sm text-destructive">{t('grading.loadFailed')}</p>;
  }

  return (
    <div className="relative space-y-6">
      <div className="relative z-10 space-y-6">
        <div className="flex flex-col gap-4 2xl:flex-row 2xl:items-center 2xl:justify-between">
          <div>
            <h2 className="text-xl font-bold sm:text-2xl">{t('dashboard.exams.results.title')}</h2>
            <p className="text-muted-foreground mt-1">{t('dashboard.exams.results.subtitle')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {canSign && (
              <Button
                variant="outline"
                onClick={handleSignClass}
                disabled={!isPeriodSelected || !periodClosed || !hasUnissued || isSigningClass}
              >
                {isSigningClass ? (
                  <Spinner className="size-4 mr-2" />
                ) : (
                  <PenLine className="size-4 mr-2" />
                )}
                {t('dashboard.exams.results.signClass')}
              </Button>
            )}
            <ResultsFilterBar
              classes={classes}
              academicPeriods={academicPeriods}
              selectedClassId={selectedClassId}
              onClassChange={setSelectedClassId}
              selectedPeriod={selectedPeriod}
              onPeriodChange={setSelectedPeriod}
            />
          </div>
        </div>
      </div>

      {isPeriodSelected && !periodClosed && (
        <Alert>
          <AlertDescription>{t('dashboard.exams.results.periodOpenNotice')}</AlertDescription>
        </Alert>
      )}

      {classStats && (
        <ResultsStatsCards
          scale={scale}
          classAverage={classStats.classAverage}
          maxAverage={classStats.maxAverage}
          passRate={classStats.passRate}
          totalStudents={classStats.totalStudents}
        />
      )}

      <ResultsTable
        scale={scale}
        sortedResults={sortedResults}
        classAverage={classStats?.classAverage}
        sortBy={sortBy}
        onSortChange={setSortBy}
        canGeneratePdf={canGeneratePdf}
        periodClosed={periodClosed}
        labels={resultsLabels}
        onOpenPdf={handleOpenPdf}
        onDownloadPdf={handleDownloadPdf}
        canSign={canSign}
        onSignStudent={handleSignStudent}
        isSigning={isSigning}
        isOpeningPdfForStudent={isOpeningPdfForStudent}
        isDownloadingPdfForStudent={isDownloadingPdfForStudent}
      />
    </div>
  );
}
