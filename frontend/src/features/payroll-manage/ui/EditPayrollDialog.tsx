import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { useTranslation } from '@shared/lib';
import {
  Button,
  Checkbox,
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
import { useCurrencies } from '@entities/currency';
import { formatMoney } from '@entities/fee';
import { useUpdateLine, type PayrollLine } from '@entities/payroll';

const cents = (value: string) => Math.round(Number(value || 0) * 100);

function EditForm({
  line,
  currency: lineCurrency,
  ownCurrencyId,
  onClose,
}: {
  line: PayrollLine;
  currency: string;
  ownCurrencyId: string | null;
  onClose: () => void;
}) {
  const { t, locale } = useTranslation();
  const update = useUpdateLine();
  const [base, setBase] = useState(String(line.baseAmount));
  const [bonus, setBonus] = useState(String(line.bonus));
  const [deduction, setDeduction] = useState(String(line.deduction));
  const [note, setNote] = useState(line.note ?? '');
  const [keep, setKeep] = useState(false);
  // What the line is paid in: the one it has, unless another of the catalogue is chosen.
  const { data: offered = [] } = useCurrencies();
  const [currencyId, setCurrencyId] = useState(line.currencyId);
  const chosen = offered.find((entry) => entry.id === currencyId);
  const currency = currencyId === line.currencyId ? lineCurrency : (chosen?.symbol ?? lineCurrency);
  // The salary on file has no currency: it is only kept from the school's own.
  const canKeep = currencyId === ownCurrencyId;

  const fields = [base, bonus, deduction].map(cents);
  const wellFormed = [base, bonus, deduction].every(
    (value) => value !== '' && Number.isFinite(Number(value)) && Number(value) >= 0,
  );
  const net = (fields[0]! + fields[1]! - fields[2]!) / 100;
  const valid = wellFormed && net >= 0 && !update.isPending;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    update.mutate(
      {
        id: line.id,
        dto: {
          baseAmount: Number(base),
          bonus: Number(bonus),
          deduction: Number(deduction),
          note: note.trim(),
          ...(currencyId && currencyId !== line.currencyId ? { currencyId } : {}),
          ...(keep && canKeep ? { saveAsSalary: true } : {}),
        },
      },
      {
        onSuccess: () => {
          toast.success(t('payroll.edit.done'));
          onClose();
        },
      },
    );
  };

  const amountField = (id: string, label: string, value: string, set: (value: string) => void) => (
    <div className="space-y-1.5">
      <Label htmlFor={id}>
        {label}
        {currency ? ` (${currency})` : ''}
      </Label>
      <Input
        id={id}
        type="number"
        inputMode="decimal"
        min={0}
        step="any"
        value={value}
        onChange={(e) => set(e.target.value)}
      />
    </div>
  );

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>{t('payroll.edit.title')}</DialogTitle>
        <DialogDescription>{line.name}</DialogDescription>
      </DialogHeader>
      <div className="grid gap-3 sm:grid-cols-3">
        {amountField('payroll-base', t('payroll.columns.base'), base, setBase)}
        {amountField('payroll-bonus', t('payroll.columns.bonus'), bonus, setBonus)}
        {amountField('payroll-deduction', t('payroll.columns.deduction'), deduction, setDeduction)}
      </div>
      {offered.length > 1 && (
        <div className="space-y-1.5">
          <Label>{t('fees.currency.label')}</Label>
          <Select value={currencyId ?? undefined} onValueChange={setCurrencyId}>
            <SelectTrigger className="w-full sm:w-56">
              <SelectValue placeholder={lineCurrency} />
            </SelectTrigger>
            <SelectContent>
              {offered.map((entry) => (
                <SelectItem key={entry.id} value={entry.id}>
                  {entry.code} ({entry.symbol})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="payroll-note">{t('payroll.edit.note')}</Label>
        <Input
          id="payroll-note"
          value={note}
          maxLength={300}
          placeholder={t('payroll.edit.notePlaceholder')}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
      <div className="flex items-start gap-2">
        <Checkbox
          id="payroll-keep"
          checked={keep && canKeep}
          disabled={!canKeep}
          onCheckedChange={(checked) => setKeep(checked === true)}
        />
        <Label htmlFor="payroll-keep" className="font-normal leading-snug">
          {t('payroll.edit.keep')}
        </Label>
      </div>
      <p className={net < 0 ? 'text-sm text-destructive' : 'text-sm font-medium'}>
        {net < 0
          ? t('payroll.edit.negative')
          : `${t('payroll.columns.net')} : ${formatMoney(net, currency, locale)}`}
      </p>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          {t('payroll.back')}
        </Button>
        <Button type="submit" disabled={!valid}>
          {update.isPending && <Spinner />}
          {t('payroll.edit.save')}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Changes what is added to and taken off a line that is still waiting; the net follows. */
export function EditPayrollDialog({
  line,
  currency,
  ownCurrencyId,
  onClose,
}: {
  line: PayrollLine | null;
  currency: string;
  /** The school's own currency, the only one a salary on file can be kept from. */
  ownCurrencyId: string | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!line} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {line && (
          <EditForm
            key={line.id}
            line={line}
            currency={currency}
            ownCurrencyId={ownCurrencyId}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
