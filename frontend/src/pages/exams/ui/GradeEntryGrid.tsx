import { useState, useEffect } from 'react';
import {
  Save,
  Check,
  X,
  AlertCircle,
  RefreshCw,
  PenLine,
  Lock,
  Printer,
  ClipboardPaste,
} from 'lucide-react';
import { toast } from 'sonner';
import { useParams } from '@tanstack/react-router';
import { useTranslation } from '@shared/lib';
import { useAppSelector } from '@shared/store/hooks';
import { selectRole, selectUserId } from '@features/auth/model/selectors';
import {
  Button,
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Alert,
  AlertDescription,
  Input,
  Label,
  Textarea,
  Spinner,
} from '@/shared/ui';
import {
  type ExamResult,
  type SheetEntry,
  downloadExamSheet,
  useExamRoster,
  useExam,
  useBulkUpsertExamResults,
  useExamResults,
} from '@entities/exams';
import { useStudents } from '@entities/student';
import { useCourses } from '@entities/courses';
import { useClasses } from '@entities/class';
import { useAcademicPeriods } from '@entities/academic-period';
import { SheetImportDialog } from './SheetImportDialog';

/** Who may correct the grades of a closed period, with a written reason (ADR-010 D5). */
const CORRECTORS = ['director', 'admin', 'super_admin'];
const MIN_REASON = 3;

/**
 * When a result was entered, and by whom when it was not the current user: a
 * teacher sees what the director entered for them (ADR-010 D4).
 */
function EnteredBy({
  result,
  currentUserId,
}: {
  result: ExamResult;
  currentUserId: string | null;
}) {
  const { t } = useTranslation();
  const date = new Date(result.gradedAt!).toLocaleDateString();
  const bySomeoneElse = !!result.gradedBy && result.gradedBy !== currentUserId;

  if (!bySomeoneElse) {
    return (
      <div className="text-xs text-muted-foreground">
        {t('dashboard.exams.gradeEntry.gradedOn')} {date}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400">
      <PenLine className="h-3 w-3 shrink-0" aria-hidden />
      <span>
        {result.gradedByName
          ? t('dashboard.exams.gradeEntry.enteredBy', { name: result.gradedByName, date })
          : t('dashboard.exams.gradeEntry.enteredByOther', { date })}
      </span>
    </div>
  );
}

interface GradeEntryGridProps {
  examId: string;
  onClose?: () => void;
}

interface StudentResultRow {
  studentId: string;
  studentName: string;
  result?: ExamResult;
  score: string;
  comment: string;
  isDirty: boolean;
}

export function GradeEntryGrid({ examId, onClose }: GradeEntryGridProps) {
  const { t, locale } = useTranslation();
  const { subSchoolId } = useParams({ strict: false });

  const { data: exam, isLoading: examLoading } = useExam(examId, subSchoolId);
  const { data: existingResults, isLoading: resultsLoading } = useExamResults(examId, subSchoolId);
  const { data: students, isLoading: studentsLoading } = useStudents(subSchoolId);
  // The class of the exam, in the order of its printed sheet. Until it is known (or
  // if it cannot be read), the campus's students are shown as before.
  const { data: roster } = useExamRoster(examId, subSchoolId);
  const [importOpen, setImportOpen] = useState(false);
  const { data: courses } = useCourses(subSchoolId);
  const { data: classes } = useClasses(subSchoolId);
  const bulkUpsert = useBulkUpsertExamResults();
  const currentUserId = useAppSelector(selectUserId);
  const role = useAppSelector(selectRole);
  const { data: periods } = useAcademicPeriods(subSchoolId ? { subSchoolId } : undefined);
  const [reason, setReason] = useState('');

  const [rows, setRows] = useState<StudentResultRow[]>([]);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  useEffect(() => {
    const people = roster
      ? roster.students.map((student) => ({ id: student.id, name: student.name }))
      : (students ?? []).map((student) => ({
          id: student.id,
          name: `${student.firstName} ${student.lastName}`,
        }));
    if (people.length === 0) return;

    const resultsMap = new Map((existingResults ?? []).map((r) => [r.studentId, r]));

    setRows(
      people.map((student) => {
        const existing = resultsMap.get(student.id);
        return {
          studentId: student.id,
          studentName: student.name,
          result: existing,
          score: existing?.score ?? '',
          comment: existing?.comment ?? '',
          isDirty: false,
        };
      }),
    );
    setHasUnsavedChanges(false);
  }, [students, roster, existingResults]);

  /** What was typed from a printed sheet goes into the grid, to be saved as usual. */
  const applySheet = (entries: SheetEntry[]) => {
    const byStudent = new Map(entries.map((entry) => [entry.studentId, entry]));
    setRows((prev) =>
      prev.map((row) => {
        const entry = byStudent.get(row.studentId);
        if (!entry || entry.status === 'blank') return row;
        return entry.status === 'absent'
          ? {
              ...row,
              score: '',
              comment: row.comment || t('gradeSheet.absent'),
              isDirty: true,
            }
          : { ...row, score: String(entry.score), isDirty: true };
      }),
    );
    setHasUnsavedChanges(true);
    toast.success(t('gradeSheet.applied'));
  };

  const printSheet = async () => {
    try {
      await downloadExamSheet(examId, locale, `feuille-${exam?.title ?? examId}.pdf`);
    } catch {
      toast.error(t('gradeSheet.printFailed'));
    }
  };

  const handleScoreChange = (studentId: string, value: string) => {
    setRows((prev) =>
      prev.map((r) => (r.studentId === studentId ? { ...r, score: value, isDirty: true } : r)),
    );
    setHasUnsavedChanges(true);
  };

  const handleCommentChange = (studentId: string, value: string) => {
    setRows((prev) =>
      prev.map((r) => (r.studentId === studentId ? { ...r, comment: value, isDirty: true } : r)),
    );
    setHasUnsavedChanges(true);
  };

  // A closed period: only the director or the administration corrects, with a reason.
  const locked = !!periods?.find((p) => p.id === exam?.academicPeriodId)?.closedAt;
  const canCorrect = !!role && CORRECTORS.includes(role);
  const readOnly = locked && !canCorrect;
  const needsReason = locked && canCorrect && reason.trim().length < MIN_REASON;

  const handleSave = () => {
    const results = rows
      .filter((r) => r.isDirty)
      .map((r) => ({
        studentId: r.studentId,
        score: r.score === '' ? null : parseFloat(r.score),
        comment: r.comment || null,
      }));

    if (results.length === 0) return;

    bulkUpsert.mutate(
      { examId, results, ...(locked && canCorrect ? { correctionReason: reason.trim() } : {}) },
      {
        onSuccess: () => {
          setHasUnsavedChanges(false);
          setRows((prev) => prev.map((r) => ({ ...r, isDirty: false })));
        },
      },
    );
  };

  const getScoreColor = (score: string, maxScore: string) => {
    if (!score) return 'text-muted-foreground';
    const percentage = (parseFloat(score) / parseFloat(maxScore)) * 100;
    if (percentage >= 80) return 'text-green-600';
    if (percentage >= 60) return 'text-blue-600';
    if (percentage >= 40) return 'text-yellow-600';
    return 'text-red-600';
  };

  const getScoreBadge = (score: string, maxScore: string) => {
    if (!score) return null;
    const percentage = (parseFloat(score) / parseFloat(maxScore)) * 100;
    return percentage >= 50 ? (
      <Badge variant="default" className="bg-green-500 shrink-0">
        <Check className="w-3 h-3 mr-1" />
        {t('dashboard.exams.gradeEntry.pass')}
      </Badge>
    ) : (
      <Badge variant="destructive" className="shrink-0">
        <X className="w-3 h-3 mr-1" />
        {t('dashboard.exams.gradeEntry.fail')}
      </Badge>
    );
  };

  if (examLoading || studentsLoading || resultsLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-muted-foreground text-center">
          <Spinner />
          <p className="mt-2 text-sm">{t('dashboard.exams.gradeEntry.loading')}</p>
        </div>
      </div>
    );
  }

  if (!exam) {
    return (
      <div className="flex items-center justify-center h-64 px-4 text-center">
        <div className="text-muted-foreground text-sm">
          {t('dashboard.exams.gradeEntry.examNotFound')}
        </div>
      </div>
    );
  }

  const courseName = courses?.find((c) => c.id === exam.courseId)?.name;
  const className = classes?.find((c) => c.id === exam.classId)?.name;
  const isRetake = !!exam.retakeOfExamId;

  const gradedCount = rows.filter((r) => r.score !== '').length;

  return (
    <div className="space-y-4 sm:space-y-6">
      <Card>
        <CardHeader className="p-4 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="text-lg sm:text-2xl break-words">{exam.title}</CardTitle>
                {isRetake && (
                  <Badge
                    variant="outline"
                    className="gap-1 text-amber-600 border-amber-600 shrink-0"
                  >
                    <RefreshCw className="w-3 h-3" />
                    {t('dashboard.exams.gradeEntry.retake')}
                  </Badge>
                )}
              </div>
              <CardDescription className="mt-2">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm">
                  {courseName && <Badge variant="outline">{courseName}</Badge>}
                  {className && <span>{className}</span>}
                  <span>
                    {t('dashboard.exams.gradeEntry.maxScore')}: {exam.maxScore}
                  </span>
                  <span>Coeff: {exam.coefficient}</span>
                </div>
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
              {hasUnsavedChanges && (
                <Badge variant="outline" className="text-amber-600 border-amber-600">
                  <AlertCircle className="w-3 h-3 mr-1" />
                  <span className="hidden sm:inline">
                    {t('dashboard.exams.gradeEntry.unsavedChanges')}
                  </span>
                  <span className="sm:hidden">{t('common.unsaved')}</span>
                </Badge>
              )}
              <div className="flex flex-wrap gap-2 w-full sm:w-auto">
                <Button variant="outline" onClick={printSheet} className="flex-1 sm:flex-none">
                  <Printer className="w-4 h-4 mr-2" />
                  {t('gradeSheet.print')}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => setImportOpen(true)}
                  disabled={readOnly}
                  className="flex-1 sm:flex-none"
                >
                  <ClipboardPaste className="w-4 h-4 mr-2" />
                  {t('gradeSheet.enter')}
                </Button>
                <Button
                  onClick={handleSave}
                  disabled={!hasUnsavedChanges || bulkUpsert.isPending || readOnly || needsReason}
                  className="flex-1 sm:flex-none"
                >
                  <Save className="w-4 h-4 mr-2" />
                  {t('dashboard.exams.gradeEntry.save')}
                </Button>
                {onClose && (
                  <Button variant="outline" onClick={onClose} className="flex-1 sm:flex-none">
                    {t('dashboard.exams.gradeEntry.close')}
                  </Button>
                )}
              </div>
            </div>
          </div>
        </CardHeader>
      </Card>

      {locked && (
        <Alert>
          <Lock className="h-4 w-4" />
          <AlertDescription className="space-y-2">
            <p>{t(canCorrect ? 'periodClosing.gridCorrect' : 'periodClosing.gridLocked')}</p>
            {canCorrect && (
              <div className="max-w-md space-y-1.5">
                <Label htmlFor="correction-reason">{t('periodClosing.correctionReason')}</Label>
                <Input
                  id="correction-reason"
                  maxLength={1000}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </div>
            )}
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardContent className="p-3 sm:p-6">
          <div className="hidden md:grid grid-cols-12 gap-4 px-4 py-2 bg-muted rounded-lg text-sm font-medium text-muted-foreground">
            <div className="col-span-4">{t('dashboard.exams.gradeEntry.student')}</div>
            <div className="col-span-2">
              {t('dashboard.exams.gradeEntry.score')} / {exam.maxScore}
            </div>
            <div className="col-span-2">{t('dashboard.exams.gradeEntry.percentage')}</div>
            <div className="col-span-2">{t('dashboard.exams.gradeEntry.status')}</div>
            <div className="col-span-2">{t('dashboard.exams.gradeEntry.comment')}</div>
          </div>

          <div className="space-y-3 md:space-y-4 md:mt-4">
            {rows.map((row) => (
              <div
                key={row.studentId}
                className={`rounded-lg border p-3 transition-colors md:grid md:grid-cols-12 md:gap-4 md:px-4 md:py-3 ${
                  row.isDirty ? 'bg-amber-50 border-amber-200' : 'bg-card'
                }`}
              >
                <div className="flex items-start justify-between gap-2 md:col-span-4 md:items-center">
                  <div className="min-w-0">
                    <div className="font-medium text-sm truncate">{row.studentName}</div>
                    {row.result?.gradedAt && (
                      <EnteredBy result={row.result} currentUserId={currentUserId} />
                    )}
                  </div>
                  <div className="md:hidden">{getScoreBadge(row.score, exam.maxScore)}</div>
                </div>

                <div className="mt-3 flex items-center gap-3 md:mt-0 md:contents">
                  <div className="flex-1 md:col-span-2">
                    <label className="mb-1 block text-xs text-muted-foreground md:hidden">
                      {t('dashboard.exams.gradeEntry.score')} / {exam.maxScore}
                    </label>
                    <Input
                      type="number"
                      step="0.5"
                      min="0"
                      max={exam.maxScore}
                      value={row.score}
                      disabled={readOnly}
                      onChange={(e) => handleScoreChange(row.studentId, e.target.value)}
                      className={`text-sm w-full md:w-24 ${getScoreColor(row.score, exam.maxScore)}`}
                      placeholder="—"
                    />
                  </div>

                  <div className="flex items-center text-sm md:col-span-2">
                    {row.score ? (
                      <span className={getScoreColor(row.score, exam.maxScore)}>
                        {((parseFloat(row.score) / parseFloat(exam.maxScore)) * 100).toFixed(1)}%
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </div>

                  <div className="hidden md:col-span-2 md:flex md:items-center">
                    {getScoreBadge(row.score, exam.maxScore)}
                  </div>
                </div>

                <div className="mt-3 md:col-span-2 md:mt-0">
                  <label className="mb-1 block text-xs text-muted-foreground md:hidden">
                    {t('dashboard.exams.gradeEntry.comment')}
                  </label>
                  <Textarea
                    value={row.comment}
                    disabled={readOnly}
                    onChange={(e) => handleCommentChange(row.studentId, e.target.value)}
                    placeholder={t('dashboard.exams.gradeEntry.addComment')}
                    className="text-sm min-h-[60px] resize-none"
                    rows={1}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="mt-6 border-t pt-4">
            <div className="flex flex-col gap-2 text-sm sm:flex-row sm:items-center sm:justify-between">
              <div className="text-muted-foreground">
                {gradedCount} / {rows.length} {t('dashboard.exams.gradeEntry.studentsGraded')}
              </div>
              {gradedCount > 0 && (
                <div className="font-medium">
                  {t('dashboard.exams.gradeEntry.average')}:{' '}
                  {(
                    rows
                      .filter((r) => r.score !== '')
                      .reduce((sum, r) => sum + parseFloat(r.score), 0) / gradedCount
                  ).toFixed(2)}{' '}
                  / {exam.maxScore}
                </div>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
      <SheetImportDialog
        examId={examId}
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onApply={applySheet}
      />
    </div>
  );
}
