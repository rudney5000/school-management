import { useMemo, useState, type FormEvent } from 'react';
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
import { CurrencySwitch } from '@entities/currency';
import {
  formatMoney,
  formatMonth,
  PAYMENT_METHODS,
  useCollectPayment,
  useStudentAccount,
  YEAR,
  type CollectedPayment,
  type PaymentMethod,
  type StudentAccount,
} from '@entities/fee';

const today = () => new Date().toLocaleDateString('en-CA');

/** What can be paid, oldest first: the fees of the year, then each month, and what each still owes. */
function buckets(account: StudentAccount) {
  const list: Array<{ key: string; owed: number; paid: boolean }> = [];
  if (account.yearly) {
    const owed = Math.max(0, account.yearly.due - account.yearly.paid);
    list.push({ key: YEAR, owed, paid: account.yearly.status === 'paid' });
  }
  for (const row of account.months) {
    list.push({
      key: row.month,
      owed: Math.max(0, row.due - row.paid),
      paid: row.status === 'paid',
    });
  }
  return list;
}

/** Takes a payment from a student, for the months they choose and the amount they bring. */
export function CollectPaymentDialog({
  studentId,
  initialMonths,
  initialCurrencyId,
  onClose,
  onCollected,
}: {
  studentId: string;
  /** The months to start with; the first one not settled when none is given. */
  initialMonths?: string[];
  /** The currency to take the money in; the school's own, or the student's only one, if none. */
  initialCurrencyId?: string;
  onClose: () => void;
  onCollected: (result: CollectedPayment, account: StudentAccount) => void;
}) {
  const { t, locale } = useTranslation();
  const [currencyId, setCurrencyId] = useState(initialCurrencyId);
  const { data: account, isLoading } = useStudentAccount(studentId, currencyId);
  const collect = useCollectPayment();
  const [chosen, setChosen] = useState<string[] | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const [date, setDate] = useState(today());
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [note, setNote] = useState('');

  const list = useMemo(() => (account ? buckets(account) : []), [account]);
  const selected = chosen ?? (initialMonths?.length ? initialMonths : defaultMonths(list));
  const suggested = list
    .filter((bucket) => selected.includes(bucket.key))
    .reduce((sum, bucket) => sum + bucket.owed, 0);
  const amount = typed ?? (suggested > 0 ? String(Math.round(suggested * 100) / 100) : '');

  const value = Number(amount);
  const valid = Number.isFinite(value) && value > 0 && selected.length > 0 && date !== '';
  const money = (n: number) => formatMoney(n, account?.currency ?? '', locale);
  const label = (key: string) =>
    key === YEAR ? t('fees.collect.yearFees') : formatMonth(key, locale);

  const toggle = (key: string) =>
    setChosen(selected.includes(key) ? selected.filter((k) => k !== key) : [...selected, key]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!valid || !account) return;
    collect.mutate(
      {
        studentId,
        dto: {
          amount: value,
          months: selected,
          paymentDate: date,
          method,
          ...(account.currencyId ? { currencyId: account.currencyId } : {}),
          ...(note.trim() ? { description: note.trim() } : {}),
        },
      },
      { onSuccess: (result) => onCollected(result, account) },
    );
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{t('fees.collect.title')}</DialogTitle>
            <DialogDescription>
              {account
                ? `${account.student.firstName} ${account.student.lastName}`
                : t('fees.account.title')}
            </DialogDescription>
          </DialogHeader>

          {isLoading || !account ? (
            <div className="py-10 text-center">
              <Spinner />
            </div>
          ) : (
            <>
              {/* Money is taken in one currency: the months and the amount are those of it. */}
              <CurrencySwitch
                currencies={account.currencies}
                value={account.currencyId}
                onChange={(id) => {
                  setCurrencyId(id);
                  setChosen(null);
                  setTyped(null);
                }}
              />
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">{t('fees.collect.months')}</legend>
                <div className="grid max-h-60 gap-0.5 overflow-y-auto rounded-lg border p-1.5">
                  {list.map((bucket) => (
                    <label
                      key={bucket.key}
                      className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted"
                    >
                      <Checkbox
                        checked={selected.includes(bucket.key)}
                        onCheckedChange={() => toggle(bucket.key)}
                      />
                      <span className="min-w-0 flex-1 truncate">{label(bucket.key)}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {bucket.paid ? t('fees.status.paid') : money(bucket.owed)}
                      </span>
                    </label>
                  ))}
                </div>
                {selected.length === 0 && (
                  <p className="text-xs text-amber-700">{t('fees.collect.noMonth')}</p>
                )}
              </fieldset>

              <div className="space-y-1.5">
                <Label htmlFor="collect-amount">
                  {t('fees.collect.amount')}
                  {account.currency ? ` (${account.currency})` : ''}
                </Label>
                <Input
                  id="collect-amount"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="any"
                  autoFocus
                  value={amount}
                  onChange={(e) => setTyped(e.target.value)}
                />
                {suggested > 0 && (
                  <p className="text-xs text-muted-foreground">
                    {t('fees.collect.remaining', { amount: money(suggested) })}
                  </p>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="collect-date">{t('fees.collect.date')}</Label>
                  <Input
                    id="collect-date"
                    type="date"
                    max={today()}
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>{t('fees.collect.method')}</Label>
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
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="collect-note">{t('fees.collect.note')}</Label>
                <Input
                  id="collect-note"
                  value={note}
                  maxLength={300}
                  placeholder={t('fees.collect.notePlaceholder')}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>
            </>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('fees.collect.cancel')}
            </Button>
            <Button type="submit" disabled={!valid || collect.isPending || !account}>
              {collect.isPending && <Spinner />}
              {t('fees.collect.submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** The first thing left to pay: the fees of the year if any, else the oldest month not settled. */
function defaultMonths(list: ReturnType<typeof buckets>): string[] {
  const first = list.find((bucket) => !bucket.paid && bucket.owed > 0) ?? list.find((b) => !b.paid);
  return first ? [first.key] : [];
}
