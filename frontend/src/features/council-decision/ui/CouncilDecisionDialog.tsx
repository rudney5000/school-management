import { useState, type FormEvent } from 'react';
import { useTranslation } from '@shared/lib';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Spinner,
  Textarea,
} from '@/shared/ui';
import { useSetDecision, type CouncilDecision } from '@entities/council';

/** The wording most schools use; the school may write its own. */
const SUGGESTIONS = ['admitted', 'repeat', 'excluded', 'redirected'] as const;

/** Wording offered under the field: a tap writes it in. */
export function DecisionSuggestions({ onPick }: { onPick: (text: string) => void }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap gap-2">
      {SUGGESTIONS.map((key) => (
        <Button
          key={key}
          type="button"
          size="sm"
          variant="outline"
          onClick={() => onPick(t(`council.suggestions.${key}`))}
        >
          {t(`council.suggestions.${key}`)}
        </Button>
      ))}
    </div>
  );
}

/** What the class council decided about one student for the term, and its remark. */
export function CouncilDecisionDialog({
  periodId,
  periodName,
  student,
  current,
  onClose,
}: {
  periodId: string;
  periodName: string;
  student: { id: string; name: string };
  current?: CouncilDecision;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const save = useSetDecision(periodId);
  const [decision, setDecision] = useState(current?.decision ?? '');
  const [remark, setRemark] = useState(current?.remark ?? '');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate({ studentId: student.id, dto: { decision, remark } }, { onSuccess: onClose });
  };
  const remove = () =>
    save.mutate(
      { studentId: student.id, dto: { decision: '', remark: '' } },
      { onSuccess: onClose },
    );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{t('council.title')}</DialogTitle>
            <DialogDescription>
              {student.name} · {periodName}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <Label htmlFor="council-decision">{t('council.decision')}</Label>
            <Input
              id="council-decision"
              autoFocus
              value={decision}
              maxLength={100}
              onChange={(e) => setDecision(e.target.value)}
            />
            <DecisionSuggestions onPick={setDecision} />
          </div>

          <div className="space-y-2">
            <Label htmlFor="council-remark">{t('council.remark')}</Label>
            <Textarea
              id="council-remark"
              value={remark}
              maxLength={500}
              rows={3}
              placeholder={t('council.remarkPlaceholder')}
              onChange={(e) => setRemark(e.target.value)}
            />
          </div>

          <p className="text-xs text-muted-foreground">{t('council.issuedNote')}</p>

          <DialogFooter className="gap-2 sm:justify-between">
            {current ? (
              <Button type="button" variant="ghost" onClick={remove} disabled={save.isPending}>
                {t('council.remove')}
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={onClose}>
                {t('council.cancel')}
              </Button>
              <Button type="submit" disabled={decision.trim() === '' || save.isPending}>
                {save.isPending && <Spinner />}
                {t('council.save')}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
