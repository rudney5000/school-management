import { useState } from 'react';
import { toast } from 'sonner';
import { useTranslation } from '@shared/lib';
import {
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Spinner,
} from '@/shared/ui';
import {
  useClassSubjects,
  useRemoveClassSubject,
  useSetClassSubject,
  type Class,
  type ClassSubject,
} from '@entities/class';

/** One subject: whether the class has it, and the coefficient it gives it in the average. */
function SubjectRow({
  classId,
  subject,
  canEdit,
}: {
  classId: string;
  subject: ClassSubject;
  canEdit: boolean;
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

  return (
    <li className="flex items-center gap-3 py-2.5">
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
    </li>
  );
}

/**
 * The subjects of a class and the coefficient of each in its average, set once for the class
 * rather than on every grade. Everyone who works with the class reads it; the direction sets it.
 */
export function ClassSubjectsDialog({
  classItem,
  canEdit,
  onClose,
}: {
  classItem: Class | null;
  canEdit: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { data, isLoading, isError } = useClassSubjects(classItem?.id);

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
        ) : data.courses.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {t('dashboard.classes.subjects.empty')}
          </p>
        ) : (
          <ul className="divide-y">
            {data.courses.map((subject) => (
              <SubjectRow
                key={subject.courseId}
                classId={classItem.id}
                subject={subject}
                canEdit={canEdit}
              />
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
