import { useState, useMemo, useEffect } from 'react';
import { useParams } from '@tanstack/react-router';
import { toast } from 'sonner';
import { useGrades, type StudentBulletin } from '@entities/grades';
import { useClasses } from '@entities/class';
import { useStudents } from '@entities/student';
import { useAcademicPeriods } from '@entities/academic-period';
import { useTranslation } from '@shared/lib';
import { toPdfLocale } from '@shared/config/i18n/locale-config';
import { courseLines, passes, percentOf, useGradingScale } from '@entities/grading';
import {
  downloadIssuedDocument,
  openIssuedDocument,
  useIssueBulletin,
  useIssuedDocuments,
  usePreviewIssuedDocument,
  type IssuedDocument,
} from '@entities/issued-document';

export type SortBy = 'average' | 'weighted' | 'name';

export function useResultsBulletin() {
  const { subSchoolId } = useParams({ strict: false });
  const { locale, t } = useTranslation();

  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [selectedPeriod, setSelectedPeriod] = useState<string>('all');
  const [chosenSort, setSortBy] = useState<SortBy>();

  const { data: scale, isLoading: scaleLoading } = useGradingScale(subSchoolId);
  /** The average the school counts: it ranks, passes and prints that one. */
  const official = scale?.weighted ? 'weightedAverage' : 'average';
  const sortBy: SortBy = chosenSort ?? (scale?.weighted ? 'weighted' : 'average');

  const { data: classes = [] } = useClasses(subSchoolId);
  const { data: students = [] } = useStudents(subSchoolId);
  const { data: academicPeriods = [] } = useAcademicPeriods(
    subSchoolId ? { subSchoolId } : undefined,
  );

  useEffect(() => {
    if (classes.length > 0 && !selectedClassId) {
      setSelectedClassId(classes[0].id);
    }
  }, [classes, selectedClassId]);

  const isPeriodSelected = selectedPeriod !== 'all';

  const { data: grades = [], isLoading: gradesLoading } = useGrades({
    classId: selectedClassId,
    subSchoolId,
    ...(isPeriodSelected && { academicPeriodId: selectedPeriod }),
  });

  const studentLookup = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);

  const studentResults = useMemo(() => {
    const studentMap = new Map<string, StudentBulletin>();

    grades.forEach((grade) => {
      const student = studentLookup.get(grade.studentId);
      const existing = studentMap.get(grade.studentId);

      if (existing) {
        existing.grades.push(grade);
      } else {
        studentMap.set(grade.studentId, {
          studentId: grade.studentId,
          studentFirstName: student?.firstName ?? '',
          studentLastName: student?.lastName ?? '',
          studentName: student
            ? `${student.firstName} ${student.lastName}`
            : grade.studentId.slice(0, 8),
          grades: [grade],
          average: 0,
          weightedAverage: 0,
          totalCoefficient: 0,
          rank: 0,
          classAverage: 0,
        });
      }
    });

    // Averages are percentages here; the screen writes them in the school's unit.
    const results = Array.from(studentMap.values()).map((result) => {
      const lines = courseLines(result.grades);

      return {
        ...result,
        average: percentOf(lines, false),
        weightedAverage: percentOf(lines, true),
        totalCoefficient: lines.reduce((sum, line) => sum + line.coefficient, 0),
      };
    });

    const sorted = [...results].sort((a, b) => b[official] - a[official]);
    const classAvg =
      sorted.length > 0 ? sorted.reduce((sum, r) => sum + r[official], 0) / sorted.length : 0;

    sorted.forEach((result) => {
      // Equal results share a position, as on the report card.
      result.rank = sorted.findIndex((other) => other[official] === result[official]) + 1;
      result.classAverage = classAvg;
    });

    return sorted;
  }, [grades, studentLookup, official]);

  const sortedResults = useMemo(() => {
    const sorted = [...studentResults];
    switch (sortBy) {
      case 'average':
        return sorted.sort((a, b) => b.average - a.average);
      case 'weighted':
        return sorted.sort((a, b) => b.weightedAverage - a.weightedAverage);
      case 'name':
        return sorted.sort((a, b) => a.studentLastName.localeCompare(b.studentLastName));
      default:
        return sorted;
    }
  }, [studentResults, sortBy]);

  const classStats = useMemo(() => {
    if (!scale || studentResults.length === 0) return null;

    const averages = studentResults.map((s) => s[official]);
    const classAverage = averages.reduce((sum, avg) => sum + avg, 0) / averages.length;
    const maxAverage = Math.max(...averages);
    const minAverage = Math.min(...averages);
    const passCount = averages.filter((average) => passes(average, scale)).length;
    const passRate = (passCount / studentResults.length) * 100;

    return {
      classAverage,
      maxAverage,
      minAverage,
      passCount,
      passRate,
      totalStudents: studentResults.length,
    };
  }, [studentResults, scale, official]);

  const period = academicPeriods.find((p) => p.id === selectedPeriod);
  const klass = classes.find((c) => c.id === selectedClassId);
  const canGeneratePdf = isPeriodSelected && !!subSchoolId && !!period && !!klass;
  /** Only a closed period has an official report card; until then it is provisional. */
  const periodClosed = period?.closedAt != null;

  // The report cards already issued to these students. A document carries the
  // names of its class and period (and the school year the period starts), not
  // their ids: that is how a row finds its own.
  const studentIds = useMemo(() => sortedResults.map((r) => r.studentId), [sortedResults]);
  const { data: issuedDocuments = [] } = useIssuedDocuments(
    isPeriodSelected ? subSchoolId : undefined,
    { documentType: 'bulletin', subjectIds: studentIds, limit: 200 },
  );
  const issuedByStudent = useMemo(() => {
    const map = new Map<string, IssuedDocument>();
    if (!period || !klass) return map;
    const year = schoolYearOf(period.startDate);
    for (const doc of issuedDocuments) {
      if (
        doc.status === 'issued' &&
        doc.subjectId &&
        doc.payload.period?.name === period.name &&
        doc.payload.period.schoolYear === year &&
        doc.payload.class?.name === klass.name
      ) {
        map.set(doc.subjectId, doc);
      }
    }
    return map;
  }, [issuedDocuments, period, klass]);

  const resultsWithIssued = useMemo(
    () => sortedResults.map((r) => ({ ...r, issued: issuedByStudent.get(r.studentId) })),
    [sortedResults, issuedByStudent],
  );

  const issueBulletin = useIssueBulletin();
  const previewPdf = usePreviewIssuedDocument();
  const [busy, setBusy] = useState<{ kind: 'open' | 'download'; studentId: string } | null>(null);
  const [signingClass, setSigningClass] = useState(false);

  const failure = (error: unknown) =>
    toast.error(error instanceof Error ? error.message : t('documentsPage.errors.unknown'));

  const handleOpenPdf = async (result: StudentBulletin & { issued?: IssuedDocument }) => {
    if (!canGeneratePdf) return;
    setBusy({ kind: 'open', studentId: result.studentId });
    try {
      if (result.issued) {
        await openIssuedDocument(result.issued);
      } else {
        // Not issued yet (the period is open, or nobody signed): the report card as it
        // would print now, marked as a draft and kept nowhere.
        const url = await previewPdf.mutateAsync({
          type: 'bulletin',
          subSchoolId: subSchoolId!,
          params: {
            studentId: result.studentId,
            classId: selectedClassId,
            academicPeriodId: selectedPeriod,
          },
          locale: toPdfLocale(locale),
        });
        window.open(url, '_blank');
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      }
    } catch (error) {
      failure(error);
    } finally {
      setBusy(null);
    }
  };

  const handleDownloadPdf = async (result: StudentBulletin & { issued?: IssuedDocument }) => {
    if (!result.issued) return;
    setBusy({ kind: 'download', studentId: result.studentId });
    try {
      await downloadIssuedDocument(result.issued);
    } catch (error) {
      failure(error);
    } finally {
      setBusy(null);
    }
  };

  const issueFor = (studentId: string) =>
    issueBulletin.mutateAsync({
      subSchoolId: subSchoolId!,
      classId: selectedClassId,
      studentId,
      academicPeriodId: selectedPeriod,
    });

  const handleSignStudent = (studentId: string) => {
    if (!subSchoolId || !isPeriodSelected) return;
    issueBulletin.mutate(
      {
        subSchoolId,
        classId: selectedClassId,
        studentId,
        academicPeriodId: selectedPeriod,
      },
      { onError: failure },
    );
  };

  /** One report card after the other: each takes its number and renders its PDF. */
  const handleSignClass = async () => {
    if (!subSchoolId || !isPeriodSelected) return;
    const pending = sortedResults.filter((r) => !issuedByStudent.has(r.studentId));
    setSigningClass(true);
    let done = 0;
    let firstError: unknown = null;
    for (const result of pending) {
      try {
        await issueFor(result.studentId);
        done += 1;
      } catch (error) {
        firstError ??= error;
      }
    }
    setSigningClass(false);
    const failed = pending.length - done;
    if (failed === 0) {
      toast.success(t('dashboard.exams.results.batchDone', { count: done }));
    } else {
      toast.error(
        t('dashboard.exams.results.batchPartial', {
          done,
          failed,
          reason: firstError instanceof Error ? firstError.message : '',
        }),
      );
    }
  };

  const isOpeningPdfForStudent = (studentId: string) =>
    busy?.kind === 'open' && busy.studentId === studentId;

  const isDownloadingPdfForStudent = (studentId: string) =>
    busy?.kind === 'download' && busy.studentId === studentId;

  return {
    classes,
    academicPeriods,
    selectedClassId,
    setSelectedClassId,
    selectedPeriod,
    setSelectedPeriod,
    sortBy,
    setSortBy,
    sortedResults: resultsWithIssued,
    classStats,
    canGeneratePdf,
    periodClosed,
    gradesLoading: gradesLoading || scaleLoading,
    scale,
    handleOpenPdf,
    handleDownloadPdf,
    isOpeningPdfForStudent,
    isDownloadingPdfForStudent,
    handleSignStudent,
    handleSignClass,
    isSigning: issueBulletin.isPending || signingClass,
    isSigningClass: signingClass,
    hasUnissued: sortedResults.some((r) => !issuedByStudent.has(r.studentId)),
    subSchoolId,
    selectedPeriodForBatch: selectedPeriod,
    isPeriodSelected,
  };
}

/** The school year a period starts, as the report card prints it: 2025-2026. */
function schoolYearOf(startDate: string): string {
  const start = new Date(startDate);
  const year = start.getUTCFullYear();
  const first = start.getUTCMonth() >= 7 ? year : year - 1;
  return `${first}-${first + 1}`;
}
