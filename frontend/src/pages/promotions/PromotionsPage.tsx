import { useMemo, useState } from 'react';
import { useParams } from '@tanstack/react-router';
import { GraduationCap } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from '@shared/lib';
import {
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Spinner,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/ui';
import { useClasses } from '@entities/class';
import { formatResult, usePromote, useRoster } from '@entities/promotion';
import { recentSchoolYears } from '@entities/statistics';

/** Nothing is decided for the student yet: they are not in the request. */
const UNDECIDED = 'undecided';
/** The other choices than a class: the student does not continue. */
const GRADUATED = 'graduated';
const LEFT = 'left';

/** A student already placed for next year, or already recorded as gone, is settled. */
const settled = (s: { next: unknown; outcome: string | null }) =>
  Boolean(s.next) || s.outcome === 'graduated' || s.outcome === 'left';

export default function PromotionsPage() {
  const { subSchoolId } = useParams({ strict: false }) as { subSchoolId?: string };
  const { t } = useTranslation();
  const years = useMemo(() => recentSchoolYears(new Date()), []);
  const [year, setYear] = useState(years[0]!);

  const { data: classes = [], isLoading: loadingClasses } = useClasses(subSchoolId);
  const [chosenClass, setChosenClass] = useState<string>();
  const classId = chosenClass ?? classes[0]?.id;

  const { data: roster, isLoading, isError } = useRoster(classId, year);
  const promote = usePromote();

  // What the director chose for each student. Nothing chosen means the class proposed for the
  // next level, graduating at the last level, or else nothing decided yet.
  const [choices, setChoices] = useState<Record<string, string>>({});
  const suggestedId = roster?.suggestedClass?.id;
  const fallback = suggestedId ?? (roster?.lastLevel ? GRADUATED : UNDECIDED);
  const choiceOf = (studentId: string) => choices[studentId] ?? fallback;
  const choose = (studentId: string, value: string) =>
    setChoices((current) => ({ ...current, [studentId]: value }));

  const open = useMemo(() => (roster?.students ?? []).filter((s) => !settled(s)), [roster]);
  const decided = open.filter((s) => choiceOf(s.studentId) !== UNDECIDED);
  const departures = decided
    .filter((s) => choiceOf(s.studentId) === GRADUATED || choiceOf(s.studentId) === LEFT)
    .map((s) => ({
      studentId: s.studentId,
      outcome: choiceOf(s.studentId) as 'graduated' | 'left',
    }));
  const moves = decided
    .filter((s) => choiceOf(s.studentId) !== GRADUATED && choiceOf(s.studentId) !== LEFT)
    .map((s) => ({ studentId: s.studentId, toClassId: choiceOf(s.studentId) }));

  /** Puts everyone who is not placed yet in the same class (the whole class moves up together). */
  const fillAll = (toClassId: string) =>
    setChoices((current) => ({
      ...current,
      ...Object.fromEntries(open.map((s) => [s.studentId, toClassId])),
    }));

  const submit = () => {
    if (!classId || decided.length === 0) return;
    promote.mutate(
      { year, fromClassId: classId, moves, departures },
      {
        onSuccess: (result) => {
          setChoices({});
          toast.success(
            t('promotions.done', {
              created: result.created,
              departed: result.departed,
              year: result.schoolYear,
            }),
          );
        },
        onError: () => toast.error(t('promotions.failed')),
      },
    );
  };

  const changeClass = (value: string) => {
    setChosenClass(value);
    setChoices({});
  };
  const changeYear = (value: string) => {
    setYear(value);
    setChoices({});
  };

  return (
    <div className="min-h-screen bg-secondary/40">
      <header className="sticky top-0 z-20 border-b bg-background">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6">
          <GraduationCap className="size-5 text-muted-foreground" aria-hidden />
          <h1 className="flex-1 text-lg font-bold tracking-tight sm:text-xl">
            {t('promotions.title')}
          </h1>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <p className="text-sm text-muted-foreground">{t('promotions.subtitle')}</p>

        {loadingClasses ? (
          <div className="py-16 text-center">
            <Spinner />
          </div>
        ) : classes.length === 0 ? (
          <p className="py-16 text-center text-sm text-muted-foreground">
            {t('promotions.noClass')}
          </p>
        ) : (
          <>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Select value={year} onValueChange={changeYear}>
                <SelectTrigger
                  className="w-full bg-background sm:w-48"
                  aria-label={t('promotions.endingYear')}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {years.map((value) => (
                    <SelectItem key={value} value={value}>
                      {value}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={classId} onValueChange={changeClass}>
                <SelectTrigger
                  className="w-full bg-background sm:w-72"
                  aria-label={t('promotions.class')}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {classes.map((klass) => (
                    <SelectItem key={klass.id} value={klass.id}>
                      {klass.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {isLoading ? (
              <div className="py-16 text-center">
                <Spinner />
              </div>
            ) : isError || !roster ? (
              <p className="py-10 text-center text-sm text-destructive">
                {t('promotions.loadFailed')}
              </p>
            ) : roster.students.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">
                {t('promotions.noStudents', { year: roster.schoolYear })}
              </p>
            ) : (
              <section className="rounded-xl border bg-card">
                <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
                  <h2 className="flex-1 font-semibold">
                    {t('promotions.table.title', { year: roster.nextSchoolYear })}
                  </h2>
                  {open.length > 0 && (
                    <Select value="" onValueChange={fillAll}>
                      <SelectTrigger
                        className="w-full bg-background sm:w-64"
                        aria-label={t('promotions.fillAll')}
                      >
                        <SelectValue placeholder={t('promotions.fillAll')} />
                      </SelectTrigger>
                      <SelectContent>
                        {classes.map((klass) => (
                          <SelectItem key={klass.id} value={klass.id}>
                            {klass.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>

                {roster.suggestedClass && open.length > 0 && (
                  <p className="px-4 pb-3 text-sm text-muted-foreground sm:px-5">
                    {t('promotions.suggested', { class: roster.suggestedClass.name })}
                  </p>
                )}

                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('promotions.table.student')}</TableHead>
                      <TableHead className="w-40">
                        {t('promotions.table.result', { year: roster.schoolYear })}
                      </TableHead>
                      <TableHead className="w-72">
                        {t('promotions.table.next', { year: roster.nextSchoolYear })}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {roster.students.map((student) => (
                      <TableRow key={student.studentId}>
                        <TableCell className="font-medium">
                          {student.lastName} {student.firstName}
                        </TableCell>
                        <TableCell>
                          {student.yearPercent === null ? (
                            <span className="text-sm text-muted-foreground">—</span>
                          ) : (
                            <span
                              className={
                                student.yearPercent < roster.scale.passPercent
                                  ? 'text-sm font-medium text-destructive'
                                  : 'text-sm font-medium'
                              }
                              title={
                                student.yearPercent < roster.scale.passPercent
                                  ? t('promotions.belowPass')
                                  : undefined
                              }
                            >
                              {formatResult(student.yearPercent, roster.scale.display)}
                            </span>
                          )}
                          {student.councilDecision && (
                            <p className="text-xs text-muted-foreground">
                              {student.councilDecision}
                            </p>
                          )}
                        </TableCell>
                        <TableCell>
                          {student.next ? (
                            <span className="text-sm text-muted-foreground">
                              {t('promotions.alreadyPlaced', { class: student.next.className })}
                            </span>
                          ) : student.outcome === 'graduated' || student.outcome === 'left' ? (
                            <span className="text-sm text-muted-foreground">
                              {t(`promotions.${student.outcome}`)}
                            </span>
                          ) : (
                            <Select
                              value={choiceOf(student.studentId)}
                              onValueChange={(value) => choose(student.studentId, value)}
                            >
                              <SelectTrigger
                                className="w-full bg-background"
                                aria-label={t('promotions.table.next', {
                                  year: roster.nextSchoolYear,
                                })}
                              >
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value={UNDECIDED}>
                                  {t('promotions.undecided')}
                                </SelectItem>
                                <SelectItem value={GRADUATED}>
                                  {t('promotions.graduated')}
                                </SelectItem>
                                <SelectItem value={LEFT}>{t('promotions.left')}</SelectItem>
                                {classes.map((klass) => (
                                  <SelectItem key={klass.id} value={klass.id}>
                                    {klass.id === roster.class.id
                                      ? t('promotions.repeats', { class: klass.name })
                                      : klass.name}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>

                <div className="flex items-center justify-between gap-3 p-4 sm:p-5">
                  <p className="text-sm text-muted-foreground">
                    {open.length === 0
                      ? t('promotions.allSettled', { year: roster.nextSchoolYear })
                      : t('promotions.summary', { chosen: decided.length, total: open.length })}
                  </p>
                  {open.length > 0 && (
                    <Button onClick={submit} disabled={decided.length === 0 || promote.isPending}>
                      {promote.isPending && <Spinner />}
                      {t('promotions.submit', { year: roster.nextSchoolYear })}
                    </Button>
                  )}
                </div>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
