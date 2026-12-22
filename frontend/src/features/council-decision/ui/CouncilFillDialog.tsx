import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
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
} from '@/shared/ui';
import { useFillDecision } from '@entities/council';
import { DecisionSuggestions } from './CouncilDecisionDialog';

/** One decision for every student of the class who has none yet: most of them are admitted. */
export function CouncilFillDialog({
  periodId,
  periodName,
  classId,
  className,
  withoutDecision,
  onClose,
}: {
  periodId: string;
  periodName: string;
  classId: string;
  className: string;
  /** How many students have no decision yet. */
  withoutDecision: number;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const fill = useFillDecision(periodId, classId);
  const [decision, setDecision] = useState('');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    fill.mutate(decision, {
      onSuccess: ({ filled }) => {
        toast.success(t('council.filled', { count: filled }));
        onClose();
      },
    });
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{t('council.fillTitle')}</DialogTitle>
            <DialogDescription>
              {className} · {periodName}
            </DialogDescription>
          </DialogHeader>

          <p className="text-sm text-muted-foreground">
            {t('council.fillHelp', { count: withoutDecision })}
          </p>

          <div className="space-y-2">
            <Label htmlFor="council-fill">{t('council.decision')}</Label>
            <Input
              id="council-fill"
              autoFocus
              value={decision}
              maxLength={100}
              onChange={(e) => setDecision(e.target.value)}
            />
            <DecisionSuggestions onPick={setDecision} />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('council.cancel')}
            </Button>
            <Button
              type="submit"
              disabled={decision.trim() === '' || withoutDecision === 0 || fill.isPending}
            >
              {fill.isPending && <Spinner />}
              {t('council.fillConfirm', { count: withoutDecision })}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
