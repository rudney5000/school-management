import { useMemo, useState } from 'react';
import { Gavel, PenLine } from 'lucide-react';
import { downloadCsv, fileSlug, useTranslation } from '@shared/lib';
import { formatResult } from '@entities/grading';
import { Alert, AlertDescription, Button, Spinner } from '@/shared/ui';
import { useResultsBulletin } from './model/useResultsBulletin';
import { ResultsFilterBar } from './ResultsFilterBar';
import { ResultsStatsCards } from './ResultsStatsCards';
import { ResultsTable } from './ResultsTable';
import { useAppSelector } from '@shared/store/hooks';
import { selectRole } from '@features/auth/model/selectors';
import { CouncilDecisionDialog, CouncilFillDialog } from '@features/council-decision';
import { useCapabilities } from '@entities/capabilities';
import { useCouncilDecisions } from '@entities/council';

/** Who may sign a report card; the server decides by the delegation of its template. */
const SIGNING_ROLES = ['director', 'admin', 'secretary', 'super_admin'];
/** Who writes what the class council decided, and who may read it. */
const DECIDING_ROLES = ['director', 'admin'];
const DECISION_READERS = [...DECIDING_ROLES, 'teacher'];
export function ResultsBulletin() {
  const { t, locale } = useTranslation();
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

  // The decisions of the council, for the term chosen: written in the cloud only.
  const capabilities = useCapabilities();
  const showDecisions =
    capabilities.council && isPeriodSelected && !!userRole && DECISION_READERS.includes(userRole);
  const canDecide = showDecisions && DECIDING_ROLES.includes(userRole!);
  const { data: decisionList = [] } = useCouncilDecisions(
    selectedPeriod,
    selectedClassId,
    showDecisions,
  );
  const decisions = useMemo(
    () => new Map(decisionList.map((decision) => [decision.studentId, decision])),
    [decisionList],
  );
  const [deciding, setDeciding] = useState<{ id: string; name: string }>();
  const [filling, setFilling] = useState(false);
  const periodName = academicPeriods.find((p) => p.id === selectedPeriod)?.name ?? '';
  const className = classes.find((c) => c.id === selectedClassId)?.name ?? '';

  /** The results on screen, in the order they are on screen, as a spreadsheet. */
  const handleExport = () => {
    if (!scale) return;
    const provisional = canGeneratePdf && !periodClosed;
    const rows = [
      [
        t('dashboard.exams.results.rank'),
        t('dashboard.exams.results.student'),
        t('dashboard.exams.results.grades'),
        t('dashboard.exams.results.totalCoefficient'),
        t('dashboard.exams.results.average'),
        t('dashboard.exams.results.weightedAvg'),
        t('dashboard.exams.results.signature'),
      ],
      ...sortedResults.map((r) => [
        r.rank ?? '',
        r.studentName,
        r.grades.length,
        r.totalCoefficient.toFixed(1),
        formatResult(r.average, scale),
        formatResult(r.weightedAverage, scale),
        provisional
          ? t('dashboard.exams.results.provisional')
          : r.issued
            ? t('dashboard.exams.results.signatureStatus.signed')
            : t('dashboard.exams.results.signatureStatus.notSigned'),
      ]),
    ];
    const className = classes.find((c) => c.id === selectedClassId)?.name ?? '';
    const periodName = academicPeriods.find((p) => p.id === selectedPeriod)?.name ?? '';
    const name = fileSlug([t('dashboard.exams.results.title'), className, periodName].join(' '));
    downloadCsv(`${name}.csv`, rows, locale);
  };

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
            {canDecide && (
              <Button
                variant="outline"
                onClick={() => setFilling(true)}
                disabled={sortedResults.length === 0}
              >
                <Gavel className="size-4 mr-2" />
                {t('council.fillButton')}
              </Button>
            )}
            <ResultsFilterBar
              classes={classes}
              academicPeriods={academicPeriods}
              selectedClassId={selectedClassId}
              onClassChange={setSelectedClassId}
              selectedPeriod={selectedPeriod}
              onPeriodChange={setSelectedPeriod}
              onExport={handleExport}
              exportDisabled={sortedResults.length === 0}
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
        decisions={showDecisions ? decisions : undefined}
        canDecide={canDecide}
        onDecide={(result) => setDeciding({ id: result.studentId, name: result.studentName })}
      />

      {deciding && (
        <CouncilDecisionDialog
          periodId={selectedPeriod}
          periodName={periodName}
          student={deciding}
          current={decisions.get(deciding.id)}
          onClose={() => setDeciding(undefined)}
        />
      )}
      {filling && (
        <CouncilFillDialog
          periodId={selectedPeriod}
          periodName={periodName}
          classId={selectedClassId}
          className={className}
          withoutDecision={sortedResults.filter((r) => !decisions.has(r.studentId)).length}
          onClose={() => setFilling(false)}
        />
      )}
    </div>
  );
}
