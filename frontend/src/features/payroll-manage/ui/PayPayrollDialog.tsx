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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Spinner,
} from '@/shared/ui';
import { formatMoney, PAYMENT_METHODS, type PaymentMethod } from '@entities/fee';
import { usePayLine, type PayrollLine } from '@entities/payroll';

const today = () => new Date().toLocaleDateString('en-CA');

function PayForm({
  line,
  currency,
  onClose,
}: {
  line: PayrollLine;
  currency: string;
  onClose: () => void;
}) {
  const { t, locale } = useTranslation();
  const pay = usePayLine();
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [date, setDate] = useState(today());
  const valid = date !== '' && !pay.isPending;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    pay.mutate(
      { id: line.id, dto: { method, paymentDate: date } },
      {
        onSuccess: () => {
          toast.success(t('payroll.pay.done'));
          onClose();
        },
      },
    );
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>{t('payroll.pay.title')}</DialogTitle>
        <DialogDescription>
          {`${line.name} — ${formatMoney(line.amount, currency, locale)}. ${t('payroll.pay.help')}`}
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>{t('payroll.pay.method')}</Label>
          <Select value={method} onValueChange={(v) => setMethod(v as PaymentMethod)}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PAYMENT_METHODS.map((m) => (
                <SelectItem key={m} value={m}>
                  {t(`fees.methods.${m}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="payroll-date">{t('payroll.pay.date')}</Label>
          <Input
            id="payroll-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          {t('payroll.back')}
        </Button>
        <Button type="submit" disabled={!valid}>
          {pay.isPending && <Spinner />}
          {t('payroll.pay.confirm')}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Pays a line: the salary also goes among the expenses of the cash. */
export function PayPayrollDialog({
  line,
  currency,
  onClose,
}: {
  line: PayrollLine | null;
  currency: string;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!line} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {line && <PayForm key={line.id} line={line} currency={currency} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}
