import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useTranslation } from '@shared/lib';
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Spinner,
} from '@/shared/ui';
import { courseApi } from '@entities/courses';
import { useTeachers, type Teacher } from '@entities/teacher';
import {
  useClassSubjects,
  useCopyClassSubjects,
  useRemoveClassSubject,
  useSetClassSubject,
  type Class,
  type ClassSubject,
} from '@entities/class';

/** The choice that leaves the teacher of the subject itself to teach it in this class. */
const OWN_TEACHER = 'own';

/** One subject: whether the class has it, and the coefficient it gives it in the average. */
function SubjectRow({
  classId,
  subject,
  canEdit,
  teachers,
}: {
  classId: string;
  subject: ClassSubject;
  canEdit: boolean;
  teachers: Teacher[];
}) {
  const { t } = useTranslation();
  const set = useSetClassSubject(classId);
  const remove = useRemoveClassSubject(classId);
  const [draft, setDraft] = useState(
    subject.coefficient === null ? '' : String(subject.coefficient),
  );
  const busy = set.isPending || remove.isPending;

  const toggle = (linked: boolean) => {
    if (linked) set.mutate({ courseId: subject.courseId });
    else remove.mutate(subject.courseId, { onSuccess: () => setDraft('') });
  };

  const saveCoefficient = () => {
    const wanted = draft.trim() === '' ? null : Number(draft);
    if (wanted !== null && (!Number.isFinite(wanted) || wanted <= 0 || wanted >= 100)) {
      toast.error(t('dashboard.classes.subjects.invalid'));
      setDraft(subject.coefficient === null ? '' : String(subject.coefficient));
      return;
    }
    if (wanted === subject.coefficient) return;
    set.mutate(
      { courseId: subject.courseId, coefficient: wanted },
      {
        onSuccess: () => toast.success(t('dashboard.classes.subjects.saved')),
        // A refusal (a closed period used it): the field goes back to what the class holds.
        onError: () => setDraft(subject.coefficient === null ? '' : String(subject.coefficient)),
      },
    );
  };

  const saveTeacher = (value: string) => {
    const wanted = value === OWN_TEACHER ? null : value;
    if (wanted === subject.teacherId) return;
    set.mutate(
      { courseId: subject.courseId, teacherId: wanted },
      { onSuccess: () => toast.success(t('dashboard.classes.subjects.teacherSaved')) },
    );
  };
  const ownTeacher = subject.courseTeacherName
    ? t('dashboard.classes.subjects.teacherOfSubject', { name: subject.courseTeacherName })
    : t('dashboard.classes.subjects.teacherNone');

  return (
    <li className="min-w-0 space-y-2 py-2.5">
      <div className="flex items-center gap-3">
        <Checkbox
          id={`subject-${subject.courseId}`}
          checked={subject.linked}
          disabled={!canEdit || busy}
          onCheckedChange={(checked) => toggle(checked === true)}
          aria-label={subject.name}
        />
        <label htmlFor={`subject-${subject.courseId}`} className="min-w-0 flex-1 text-sm">
          <span className="font-medium">{subject.name}</span>
          <span className="text-muted-foreground"> · {subject.code}</span>
        </label>
        {subject.linked && (
          <Input
            type="number"
            inputMode="decimal"
            min={0}
            step="any"
            className="h-9 w-24 text-right"
            value={draft}
            placeholder={t('dashboard.classes.subjects.noCoefficient')}
            aria-label={`${t('dashboard.classes.subjects.coefficient')} — ${subject.name}`}
            disabled={!canEdit || busy}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={saveCoefficient}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
        )}
      </div>
      {subject.linked &&
        (canEdit ? (
          <div className="flex min-w-0 items-center gap-2 pl-7">
            <span className="shrink-0 text-xs text-muted-foreground">
              {t('dashboard.classes.subjects.teacher')}
            </span>
            <Select
              value={subject.teacherId ?? OWN_TEACHER}
              onValueChange={saveTeacher}
              disabled={busy}
            >
              <SelectTrigger
                className="h-9 w-full min-w-0 [&>span]:truncate"
                aria-label={`${t('dashboard.classes.subjects.teacher')} — ${subject.name}`}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={OWN_TEACHER}>{ownTeacher}</SelectItem>
                {teachers.map((teacher) => (
                  <SelectItem key={teacher.id} value={teacher.id}>
                    {teacher.firstName} {teacher.lastName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : (
          <p className="pl-7 text-xs text-muted-foreground">
            {t('dashboard.classes.subjects.teacher')} :{' '}
            {subject.teacherName ??
              subject.courseTeacherName ??
              t('dashboard.classes.subjects.teacherNone')}
          </p>
        ))}
    </li>
  );
}

/** A code for a subject written without one: its first letters, in capitals. */
const codeOf = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()
    .slice(0, 6);

/**
 * Makes a subject of the school and gives it to this class in one go, so that a school is not
 * held to a list it did not write: the subjects are the ones it names.
 */
function CreateSubject({ classItem }: { classItem: Class }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const set = useSetClassSubject(classItem.id);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [coefficient, setCoefficient] = useState('');
  const [creating, setCreating] = useState(false);

  const wanted = coefficient.trim() === '' ? null : Number(coefficient);
  const validCoefficient =
    wanted === null || (Number.isFinite(wanted) && wanted > 0 && wanted < 100);
  const finalCode = code.trim() || codeOf(name);
  const valid = name.trim() !== '' && finalCode !== '' && validCoefficient && !creating;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    setCreating(true);
    try {
      const made = await courseApi.create({
        name: name.trim(),
        code: finalCode,
        credits: 0,
        subSchoolId: classItem.subSchoolId,
      });
      if (!made.IsSuccess) {
        toast.error((made.result as { Message: string }).Message);
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ['courses'] });
      await set.mutateAsync({
        courseId: (made.result as { id: string }).id,
        ...(wanted !== null ? { coefficient: wanted } : {}),
      });
      toast.success(t('dashboard.classes.subjects.created'));
      setName('');
      setCode('');
      setCoefficient('');
    } finally {
      setCreating(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-2 rounded-lg bg-muted/40 p-3">
      <p className="text-sm font-medium">{t('dashboard.classes.subjects.createTitle')}</p>
      <p className="text-xs text-muted-foreground">{t('dashboard.classes.subjects.createHelp')}</p>
      <div className="grid gap-2 sm:grid-cols-[1fr_6rem_5rem]">
        <div className="space-y-1">
          <Label htmlFor="new-subject-name" className="text-xs">
            {t('dashboard.classes.subjects.createName')}
          </Label>
          <Input
            id="new-subject-name"
            value={name}
            maxLength={100}
            className="bg-background"
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="new-subject-code" className="text-xs">
            {t('dashboard.classes.subjects.createCode')}
          </Label>
          <Input
            id="new-subject-code"
            value={code}
            maxLength={20}
            placeholder={codeOf(name)}
            className="bg-background"
            onChange={(e) => setCode(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="new-subject-coef" className="text-xs">
            {t('dashboard.classes.subjects.noCoefficient')}
          </Label>
          <Input
            id="new-subject-coef"
            type="number"
            inputMode="decimal"
            min={0}
            step="any"
            value={coefficient}
            className="bg-background text-right"
            onChange={(e) => setCoefficient(e.target.value)}
          />
        </div>
      </div>
      <Button type="submit" size="sm" disabled={!valid}>
        {creating && <Spinner />}
        {t('dashboard.classes.subjects.createButton')}
      </Button>
    </form>
  );
}

/** Completes the class with the subjects and coefficients of another one of the school. */
function CopyFrom({ classItem, classes }: { classItem: Class; classes: Class[] }) {
  const { t } = useTranslation();
  const copy = useCopyClassSubjects(classItem.id);
  const [from, setFrom] = useState<string>();
  const others = classes.filter((klass) => klass.id !== classItem.id);
  if (others.length === 0) return null;

  const run = () => {
    if (!from) return;
    copy.mutate(from, {
      onSuccess: (result) => {
        const done = t('dashboard.classes.subjects.copied', {
          added: result.added,
          filled: result.filled,
          kept: result.kept,
        });
        toast.success(
          result.locked > 0
            ? `${done} ${t('dashboard.classes.subjects.copiedLocked', { count: result.locked })}`
            : done,
        );
        setFrom(undefined);
      },
    });
  };

  return (
    <div className="space-y-2 rounded-lg bg-muted/40 p-3">
      <p className="text-sm font-medium">{t('dashboard.classes.subjects.copyTitle')}</p>
      <p className="text-xs text-muted-foreground">{t('dashboard.classes.subjects.copyHelp')}</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Select value={from ?? ''} onValueChange={setFrom}>
          <SelectTrigger
            className="w-full bg-background"
            aria-label={t('dashboard.classes.subjects.copyFrom')}
          >
            <SelectValue placeholder={t('dashboard.classes.subjects.copyFrom')} />
          </SelectTrigger>
          <SelectContent>
            {others.map((klass) => (
              <SelectItem key={klass.id} value={klass.id}>
                {klass.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button onClick={run} disabled={!from || copy.isPending}>
          {copy.isPending && <Spinner />}
          {t('dashboard.classes.subjects.copyButton')}
        </Button>
      </div>
    </div>
  );
}

/**
 * The subjects of a class and the coefficient of each in its average, set once for the class
 * rather than on every grade. Everyone who works with the class reads it; the direction sets it.
 */
export function ClassSubjectsDialog({
  classItem,
  classes,
  canEdit,
  onClose,
}: {
  classItem: Class | null;
  /** The classes of the school, to copy the subjects of one of them. */
  classes: Class[];
  canEdit: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { data, isLoading, isError } = useClassSubjects(classItem?.id);
  // Only the direction names a teacher, so only it needs the list.
  const { data: teachers = [] } = useTeachers(canEdit ? classItem?.subSchoolId : undefined);

  return (
    <Dialog open={!!classItem} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {t('dashboard.classes.subjects.title')}
            {classItem ? ` — ${classItem.name}` : ''}
          </DialogTitle>
          <DialogDescription>
            {canEdit
              ? t('dashboard.classes.subjects.help')
              : t('dashboard.classes.subjects.readOnly')}
          </DialogDescription>
        </DialogHeader>
        {isLoading ? (
          <div className="py-10 text-center">
            <Spinner />
          </div>
        ) : isError || !data || !classItem ? (
          <p className="py-6 text-center text-sm text-destructive">
            {t('dashboard.classes.subjects.loadFailed')}
          </p>
        ) : (
          <>
            {canEdit && <CreateSubject key={`create-${classItem.id}`} classItem={classItem} />}
            {canEdit && data.courses.length > 0 && (
              <CopyFrom key={classItem.id} classItem={classItem} classes={classes} />
            )}
            {data.courses.length === 0 && (
              <p className="py-6 text-center text-sm text-muted-foreground">
                {t(
                  canEdit
                    ? 'dashboard.classes.subjects.emptyCanCreate'
                    : 'dashboard.classes.subjects.empty',
                )}
              </p>
            )}
            <ul className="min-w-0 divide-y">
              {data.courses.map((subject) => (
                <SubjectRow
                  // The field starts from what the class holds: it is made again when that changes
                  // (a copy, or a refusal), rather than keeping what was typed before.
                  key={`${subject.courseId}:${subject.coefficient ?? ''}`}
                  classId={classItem.id}
                  subject={subject}
                  canEdit={canEdit}
                  teachers={teachers}
                />
              ))}
            </ul>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
