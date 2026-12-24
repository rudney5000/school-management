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
import { useCancelLine, type PayrollLine } from '@entities/payroll';

function CancelForm({ line, onClose }: { line: PayrollLine; onClose: () => void }) {
  const { t } = useTranslation();
  const cancel = useCancelLine();
  const [reason, setReason] = useState('');
  const valid = reason.trim().length >= 3 && !cancel.isPending;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    cancel.mutate(
      { id: line.id, reason: reason.trim() },
      {
        onSuccess: () => {
          toast.success(t('payroll.cancel.done'));
          onClose();
        },
      },
    );
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>{t('payroll.cancel.title')}</DialogTitle>
        <DialogDescription>
          {`${line.name} — ${
            line.status === 'PAID' ? t('payroll.cancel.helpPaid') : t('payroll.cancel.helpWaiting')
          }`}
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-1.5">
        <Label htmlFor="payroll-reason">{t('payroll.cancel.reason')}</Label>
        <Input
          id="payroll-reason"
          value={reason}
          maxLength={200}
          onChange={(e) => setReason(e.target.value)}
        />
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          {t('payroll.back')}
        </Button>
        <Button type="submit" variant="destructive" disabled={!valid}>
          {cancel.isPending && <Spinner />}
          {t('payroll.cancel.confirm')}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Cancels a line; when it was paid, the expense it wrote in the cash is voided with it. */
export function CancelPayrollDialog({
  line,
  onClose,
}: {
  line: PayrollLine | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!line} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {line && <CancelForm key={line.id} line={line} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}
