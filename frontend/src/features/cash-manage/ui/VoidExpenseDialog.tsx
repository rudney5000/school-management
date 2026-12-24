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
import { useVoidExpense, type Expense } from '@entities/cash';

/** Cancels an expense: it must say why, and the line stays in the books. */
export function VoidExpenseDialog({
  expense,
  onClose,
}: {
  expense: Expense | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const voidExpense = useVoidExpense();
  const [reason, setReason] = useState('');
  const valid = reason.trim().length >= 3 && !voidExpense.isPending;

  const close = () => {
    setReason('');
    onClose();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!expense || !valid) return;
    voidExpense.mutate(
      { id: expense.id, reason: reason.trim() },
      {
        onSuccess: () => {
          toast.success(t('cash.void.done'));
          close();
        },
      },
    );
  };

  return (
    <Dialog open={!!expense} onOpenChange={(open) => !open && close()}>
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{t('cash.void.title')}</DialogTitle>
            <DialogDescription>
              {expense ? `${expense.label} — ${t('cash.void.help')}` : t('cash.void.help')}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="void-reason">{t('cash.void.reason')}</Label>
            <Input
              id="void-reason"
              value={reason}
              maxLength={200}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close}>
              {t('cash.void.back')}
            </Button>
            <Button type="submit" variant="destructive" disabled={!valid}>
              {voidExpense.isPending && <Spinner />}
              {t('cash.void.confirm')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
