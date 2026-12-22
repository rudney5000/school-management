import { useMemo, useState } from 'react';
import { useParams } from '@tanstack/react-router';
import { Camera, Contact, Printer, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from '@shared/lib';
import { deriveBrand } from '@shared/lib/brand';
import { useAppSelector } from '@shared/store/hooks';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Badge,
  Button,
  Checkbox,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Spinner,
} from '@/shared/ui';
import { selectRole } from '@features/auth/model/selectors';
import { printCards } from '@features/student-cards';
import { useClassCards, useIssueCards, useRevokeCard, type CardStudent } from '@entities/card';
import { useClasses } from '@entities/class';
import { subSchoolLogoUrl, useSubSchool } from '@entities/sub-school';

const MANAGERS = ['admin', 'director'];
/** The band of a school that has not chosen a colour: the one of its documents. */
const DEFAULT_BAND = '#1e3a5f';

export default function StudentCardsPage() {
  const { subSchoolId } = useParams({ strict: false }) as { subSchoolId?: string };
  const { t, locale } = useTranslation();
  const role = useAppSelector(selectRole);
  const schoolId = useAppSelector((state) => state.auth.schoolId);
  const canManage = !!role && MANAGERS.includes(role);

  const { data: campus } = useSubSchool(subSchoolId, schoolId ?? undefined);
  const { data: classes = [], isLoading: loadingClasses } = useClasses(subSchoolId);
  const [chosenClass, setChosenClass] = useState<string>();
  const classId = chosenClass ?? classes[0]?.id;
  const { data, isLoading, isError } = useClassCards(classId);

  // Everyone of the class is ticked; the person unticks those they do not want.
  const [unticked, setUnticked] = useState<Set<string>>(new Set());
  const [lost, setLost] = useState<CardStudent | null>(null);
  const issue = useIssueCards();
  const revoke = useRevokeCard();

  const students = useMemo(() => data?.students ?? [], [data]);
  const ticked = students.filter((student) => !unticked.has(student.studentId));
  const allTicked = students.length > 0 && ticked.length === students.length;

  const toggle = (studentId: string) =>
    setUnticked((current) => {
      const next = new Set(current);
      if (!next.delete(studentId)) next.add(studentId);
      return next;
    });

  const print = () => {
    const brand = deriveBrand(campus?.themeColor ?? DEFAULT_BAND, 'light');
    issue.mutate(
      ticked.map((student) => student.studentId),
      {
        onSuccess: ({ cards }) => {
          const opened = printCards(
            cards,
            {
              name: campus?.name ?? '',
              logoUrl: subSchoolLogoUrl(campus),
              band: brand.brand,
              onBand: brand.brandForeground,
            },
            {
              title: t('studentCards.print.title'),
              class: t('studentCards.print.class'),
              schoolYear: t('studentCards.print.schoolYear'),
              number: t('studentCards.print.number'),
              sheet: t('studentCards.print.sheet'),
            },
          );
          if (!opened) toast.error(t('studentCards.print.blocked'));
        },
      },
    );
  };

  return (
    <div className="min-h-screen bg-secondary/40">
      <header className="sticky top-0 z-20 border-b bg-background">
        <div className="mx-auto flex h-16 max-w-4xl items-center gap-3 px-4 sm:px-6">
          <Contact className="size-5 text-muted-foreground" aria-hidden />
          <h1 className="flex-1 text-lg font-bold tracking-tight sm:text-xl">
            {t('studentCards.title')}
          </h1>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <p className="text-sm text-muted-foreground">{t('studentCards.subtitle')}</p>

        {loadingClasses ? (
          <div className="py-16 text-center">
            <Spinner />
          </div>
        ) : classes.length === 0 ? (
          <p className="py-16 text-center text-sm text-muted-foreground">
            {t('studentCards.noClass')}
          </p>
        ) : (
          <>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <Select
                value={classId}
                onValueChange={(value) => {
                  setChosenClass(value);
                  setUnticked(new Set());
                }}
              >
                <SelectTrigger
                  className="w-full bg-background sm:w-72"
                  aria-label={t('studentCards.class')}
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
              <Button onClick={print} disabled={ticked.length === 0 || issue.isPending}>
                {issue.isPending ? <Spinner /> : <Printer className="mr-2 size-4" />}
                {t('studentCards.print.button', { count: ticked.length })}
              </Button>
            </div>

            {isLoading ? (
              <div className="py-16 text-center">
                <Spinner />
              </div>
            ) : isError || !data ? (
              <p className="py-10 text-center text-sm text-destructive">
                {t('studentCards.loadFailed')}
              </p>
            ) : students.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">
                {t('studentCards.noStudents')}
              </p>
            ) : (
              <section className="rounded-xl border bg-card">
                <label className="flex items-center gap-3 border-b px-4 py-3 text-sm font-medium">
                  <Checkbox
                    checked={allTicked}
                    onCheckedChange={() =>
                      setUnticked(allTicked ? new Set(students.map((s) => s.studentId)) : new Set())
                    }
                  />
                  <span className="flex-1">
                    {t('studentCards.students', { count: students.length })}
                  </span>
                  <span className="font-normal text-muted-foreground">{data.schoolYear}</span>
                </label>
                <ul className="divide-y">
                  {students.map((student) => (
                    <li key={student.studentId} className="flex items-center gap-3 px-4 py-3">
                      <Checkbox
                        checked={!unticked.has(student.studentId)}
                        onCheckedChange={() => toggle(student.studentId)}
                        aria-label={`${student.firstName} ${student.lastName}`}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">
                          {student.firstName} {student.lastName}
                        </p>
                        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                          <span
                            className="inline-flex items-center gap-1"
                            title={t(
                              student.hasPhoto ? 'studentCards.photo.yes' : 'studentCards.photo.no',
                            )}
                          >
                            <Camera className="size-3.5" aria-hidden />
                            {t(
                              student.hasPhoto ? 'studentCards.photo.yes' : 'studentCards.photo.no',
                            )}
                          </span>
                          {student.card && (
                            <span>
                              {t('studentCards.issued', {
                                number: student.card.number,
                                date: new Date(student.card.issuedAt).toLocaleDateString(locale),
                              })}
                            </span>
                          )}
                        </p>
                      </div>
                      {student.card ? (
                        <Badge variant="success">{t('studentCards.status.issued')}</Badge>
                      ) : (
                        <Badge variant="muted">{t('studentCards.status.none')}</Badge>
                      )}
                      {canManage && student.card && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-8 text-muted-foreground hover:text-destructive"
                          title={t('studentCards.lost.button')}
                          onClick={() => setLost(student)}
                        >
                          <Undo2 className="size-4" />
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <p className="text-xs leading-relaxed text-muted-foreground">
              {t('studentCards.help')}
            </p>
          </>
        )}
      </main>

      <AlertDialog open={!!lost} onOpenChange={(open) => !open && setLost(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('studentCards.lost.title')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('studentCards.lost.help', {
                name: lost ? `${lost.firstName} ${lost.lastName}` : '',
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('studentCards.lost.cancel')}</AlertDialogCancel>
            <Button
              variant="destructive"
              disabled={revoke.isPending}
              onClick={() =>
                lost?.card && revoke.mutate(lost.card.id, { onSuccess: () => setLost(null) })
              }
            >
              {revoke.isPending && <Spinner />}
              {t('studentCards.lost.confirm')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
