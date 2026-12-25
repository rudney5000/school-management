import { useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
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
import { DeleteAlert } from '@shared/ui/deleteAlert';
import { useCurrencies } from '@entities/currency';
import {
  formatMoney,
  useAddFeeItem,
  useRemoveFeeItem,
  FEE_AUDIENCES,
  type FeeAudience,
  type FeeFrequency,
  type CurrencyRef,
  type FeeItem,
} from '@entities/fee';

const OWN = 'own';

/** The fees of a class: one line each. Only those who set the fees can change them. */
export function FeeItemsCard({
  classId,
  items,
  ownCurrency,
  canManage,
}: {
  classId: string;
  items: FeeItem[];
  /** The school's own currency, which a new line is in unless another is chosen. */
  ownCurrency?: CurrencyRef;
  canManage: boolean;
}) {
  const { t, locale } = useTranslation();
  const add = useAddFeeItem(classId);
  const remove = useRemoveFeeItem();
  const [label, setLabel] = useState('');
  const [amount, setAmount] = useState('');
  const [frequency, setFrequency] = useState<FeeFrequency>('MONTHLY');
  const [audience, setAudience] = useState<FeeAudience>('ALL');
  // The currencies the platform offers; a school without one of its own keeps its own as before.
  const { data: offered = [] } = useCurrencies();
  const [chosenCurrency, setChosenCurrency] = useState<string>();
  const currencyKey = chosenCurrency ?? ownCurrency?.id ?? OWN;
  const currency =
    currencyKey === OWN
      ? (ownCurrency?.symbol ?? '')
      : (offered.find((entry) => entry.id === currencyKey)?.symbol ?? ownCurrency?.symbol ?? '');
  const [toRemove, setToRemove] = useState<FeeItem | null>(null);

  const value = Number(amount);
  const valid = label.trim() !== '' && Number.isFinite(value) && value > 0;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    add.mutate(
      {
        label: label.trim(),
        amount: value,
        frequency,
        audience,
        ...(currencyKey === OWN ? {} : { currencyId: currencyKey }),
      },
      {
        onSuccess: () => {
          setLabel('');
          setAmount('');
        },
      },
    );
  };

  return (
    <section className="rounded-xl border bg-card p-4 sm:p-5">
      <h2 className="font-semibold">{t('fees.items.title')}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t('fees.items.help')}</p>

      {items.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">{t('fees.items.empty')}</p>
      ) : (
        <ul className="mt-4 divide-y">
          {items.map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-3 py-2.5">
              <span className="min-w-0 truncate">
                {item.label}
                <span className="text-sm text-muted-foreground">
                  {' · '}
                  {t(`fees.items.${item.frequency === 'MONTHLY' ? 'monthly' : 'yearly'}`)}
                  {item.audience !== 'ALL' && ` · ${t(`fees.items.audience${item.audience}`)}`}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <span className="font-medium tabular-nums">
                  {formatMoney(item.amount, item.currency, locale)}
                </span>
                {canManage && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-8 text-muted-foreground hover:text-destructive"
                    title={t('fees.items.remove')}
                    onClick={() => setToRemove(item)}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}

      {canManage && (
        <form
          onSubmit={submit}
          className="mt-4 grid gap-3 sm:grid-cols-[1fr_9rem_9rem_11rem_13rem_auto] sm:items-end"
        >
          <div className="space-y-1.5">
            <Label htmlFor="fee-label">{t('fees.items.label')}</Label>
            <Input
              id="fee-label"
              value={label}
              maxLength={100}
              placeholder={t('fees.items.labelPlaceholder')}
              onChange={(e) => setLabel(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fee-amount">
              {t('fees.items.amount')}
              {currency ? ` (${currency})` : ''}
            </Label>
            <Input
              id="fee-amount"
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>{t('fees.currency.label')}</Label>
            <Select value={currencyKey} onValueChange={setChosenCurrency}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {/* A school with no currency of the catalogue keeps writing its own. */}
                {!ownCurrency?.id && ownCurrency && (
                  <SelectItem value={OWN}>
                    {ownCurrency.symbol || t('fees.currency.own')}
                  </SelectItem>
                )}
                {offered.map((entry) => (
                  <SelectItem key={entry.id} value={entry.id}>
                    {entry.code} ({entry.symbol})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>{t('fees.items.frequency')}</Label>
            <Select value={frequency} onValueChange={(v) => setFrequency(v as FeeFrequency)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="MONTHLY">{t('fees.items.monthly')}</SelectItem>
                <SelectItem value="YEARLY">{t('fees.items.yearly')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>{t('fees.items.audience')}</Label>
            <Select value={audience} onValueChange={(v) => setAudience(v as FeeAudience)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {FEE_AUDIENCES.map((value) => (
                  <SelectItem key={value} value={value}>
                    {t(`fees.items.audience${value}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button type="submit" disabled={!valid || add.isPending}>
            {add.isPending ? <Spinner /> : <Plus className="mr-1.5 size-4" />}
            {t('fees.items.add')}
          </Button>
        </form>
      )}

      <DeleteAlert
        isOpen={!!toRemove}
        isLoading={remove.isPending}
        onOpenChange={(open) => !open && setToRemove(null)}
        onClick={() =>
          toRemove && remove.mutate(toRemove.id, { onSuccess: () => setToRemove(null) })
        }
      />
    </section>
  );
}
