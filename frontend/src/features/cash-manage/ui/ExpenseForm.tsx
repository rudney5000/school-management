import { useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from '@shared/lib';
import {
  Button,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Spinner,
} from '@/shared/ui';
import { EXPENSE_CATEGORIES, useCreateExpense, type ExpenseCategory } from '@entities/cash';
import { PAYMENT_METHODS, type PaymentMethod } from '@entities/fee';

const today = () => new Date().toLocaleDateString('en-CA');

/** Writes down what the school has just spent. */
export function ExpenseForm({
  currency,
  currencyId,
}: {
  /** How the currency of the journal in view is written: what is spent is written in it. */
  currency: string;
  currencyId?: string;
}) {
  const { t } = useTranslation();
  const create = useCreateExpense();
  const [date, setDate] = useState(today());
  const [category, setCategory] = useState<ExpenseCategory>('SUPPLIES');
  const [label, setLabel] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [payee, setPayee] = useState('');

  const value = Number(amount);
  const valid =
    date !== '' && label.trim() !== '' && Number.isFinite(value) && value > 0 && !create.isPending;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    create.mutate(
      {
        expenseDate: date,
        category,
        label: label.trim(),
        amount: value,
        method,
        ...(payee.trim() ? { payee: payee.trim() } : {}),
        ...(currencyId ? { currencyId } : {}),
      },
      {
        onSuccess: () => {
          setLabel('');
          setAmount('');
          setPayee('');
          toast.success(t('cash.form.added'));
        },
      },
    );
  };

  return (
    <section className="rounded-xl border bg-card p-4 sm:p-5">
      <h2 className="font-semibold">{t('cash.form.title')}</h2>
      <form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="expense-date">{t('cash.form.date')}</Label>
          <Input
            id="expense-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label>{t('cash.form.category')}</Label>
          <Select value={category} onValueChange={(v) => setCategory(v as ExpenseCategory)}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {EXPENSE_CATEGORIES.map((c) => (
                <SelectItem key={c} value={c}>
                  {t(`cash.categories.${c}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="expense-amount">
            {t('cash.form.amount')}
            {currency ? ` (${currency})` : ''}
          </Label>
          <Input
            id="expense-amount"
            type="number"
            inputMode="decimal"
            min={0}
            step="any"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </div>
        <div className="space-y-1.5 sm:col-span-2 lg:col-span-1">
          <Label htmlFor="expense-label">{t('cash.form.label')}</Label>
          <Input
            id="expense-label"
            value={label}
            maxLength={200}
            placeholder={t('cash.form.labelPlaceholder')}
            onChange={(e) => setLabel(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label>{t('cash.form.method')}</Label>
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
          <Label htmlFor="expense-payee">{t('cash.form.payee')}</Label>
          <Input
            id="expense-payee"
            value={payee}
            maxLength={150}
            onChange={(e) => setPayee(e.target.value)}
          />
        </div>
        <div className="sm:col-span-2 lg:col-span-3">
          <Button type="submit" disabled={!valid}>
            {create.isPending ? <Spinner /> : <Plus className="mr-1.5 size-4" />}
            {t('cash.form.add')}
          </Button>
        </div>
      </form>
    </section>
  );
}
