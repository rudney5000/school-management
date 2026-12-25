import { useState } from 'react';
import { Printer, Undo2 } from 'lucide-react';
import { useTranslation } from '@shared/lib';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Badge,
  Button,
  Spinner,
} from '@/shared/ui';
import {
  formatMoney,
  formatMonth,
  useCancelPayment,
  YEAR,
  type FeeReceipt,
  type FeeStatus,
  type StudentAccount,
} from '@entities/fee';
import { CurrencySwitch } from '@entities/currency';
import { FeeStatusBadge } from './FeeStatusBadge';

/**
 * A student's account, month by month: what is owed, what was paid, and every receipt. The staff
 * take payments from it; a family only reads it and prints its receipts.
 */
export function StudentAccountPanel({
  account,
  canCollect,
  canManage,
  onCollect,
  onReceipt,
  onCurrency,
}: {
  account: StudentAccount;
  canCollect: boolean;
  canManage: boolean;
  /** Asked to take a payment, for these months (none: the first that is owed). */
  onCollect: (months: string[]) => void;
  onReceipt: (receipt: FeeReceipt) => void;
  /** Asked to read the account in another currency, when the student has more than one. */
  onCurrency?: (currencyId: string | undefined) => void;
}) {
  const { t, locale } = useTranslation();
  const cancel = useCancelPayment();
  const [toCancel, setToCancel] = useState<FeeReceipt | null>(null);

  const money = (amount: number) => formatMoney(amount, account.currency, locale);
  const day = (iso: string) => new Date(iso).toLocaleDateString(locale);
  const monthsText = (months: string[]) =>
    months
      .map((m) => (m === YEAR ? t('fees.collect.yearFees') : formatMonth(m, locale)))
      .join(', ');
  const hasMonthly = account.months.some((row) => row.due > 0);

  const row = (key: string, label: string, due: number, paid: number, status: FeeStatus) => (
    <li key={key} className="py-2.5 text-sm">
      <div className="flex items-center gap-3">
        <span className="min-w-0 flex-1 font-medium">{label}</span>
        <span className="hidden w-24 text-right tabular-nums text-muted-foreground sm:block">
          {money(due)}
        </span>
        <span className="hidden w-24 text-right tabular-nums sm:block">{money(paid)}</span>
        <span className="shrink-0 sm:w-20 sm:text-right">
          <FeeStatusBadge status={status} />
        </span>
        {canCollect && (
          <Button
            size="sm"
            variant="outline"
            className="shrink-0"
            disabled={status === 'paid'}
            onClick={() => onCollect([key])}
          >
            {t('fees.table.collect')}
          </Button>
        )}
      </div>
      {/* On a phone the two amounts sit under the month, where they have room. */}
      <p className="mt-0.5 text-xs text-muted-foreground tabular-nums sm:hidden">
        {money(paid)} / {money(due)}
      </p>
    </li>
  );

  return (
    <div className="space-y-5">
      {onCurrency && (
        <CurrencySwitch
          currencies={account.currencies}
          value={account.currencyId}
          onChange={onCurrency}
        />
      )}
      <div className="grid grid-cols-3 gap-3 text-center">
        {(
          [
            ['due', account.due],
            ['paid', account.paid],
            ['balance', account.balance],
          ] as const
        ).map(([key, amount]) => (
          <div key={key} className="rounded-lg border bg-muted/40 p-3">
            <p className="text-xs text-muted-foreground">{t(`fees.summary.${key}`)}</p>
            <p className="mt-1 text-sm font-semibold tabular-nums sm:text-base">
              {key === 'balance' && amount < 0
                ? t('fees.credit', { amount: money(-amount) })
                : money(amount)}
            </p>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between gap-3">
        <FeeStatusBadge status={account.status} />
        {canCollect && (
          <Button size="sm" onClick={() => onCollect([])}>
            {t('fees.table.collect')}
          </Button>
        )}
      </div>

      <section>
        <div className="flex items-center gap-3 border-b pb-1 text-xs text-muted-foreground">
          <span className="flex-1">{t('fees.account.months')}</span>
          <span className="hidden w-24 text-right sm:block">{t('fees.summary.due')}</span>
          <span className="hidden w-24 text-right sm:block">{t('fees.summary.paid')}</span>
          <span className="hidden w-20 sm:block" />
          {canCollect && <span className="hidden w-[5.5rem] sm:block" />}
        </div>
        {!hasMonthly && !account.yearly ? (
          <p className="mt-2 text-sm text-muted-foreground">{t('fees.account.noLines')}</p>
        ) : (
          <ul className="divide-y">
            {account.yearly &&
              row(
                YEAR,
                t('fees.collect.yearFees'),
                account.yearly.due,
                account.yearly.paid,
                account.yearly.status,
              )}
            {hasMonthly &&
              account.months.map((m) =>
                row(m.month, formatMonth(m.month, locale), m.due, m.paid, m.status),
              )}
          </ul>
        )}
      </section>

      <section>
        <h3 className="text-sm font-semibold">{t('fees.account.payments')}</h3>
        {account.receipts.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">{t('fees.account.noPayments')}</p>
        ) : (
          <ul className="mt-2 divide-y text-sm">
            {account.receipts.map((receipt) => {
              const counts = receipt.status === 'PAID';
              return (
                <li key={receipt.id} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <p
                      className={
                        counts
                          ? 'font-medium tabular-nums'
                          : 'tabular-nums text-muted-foreground line-through'
                      }
                    >
                      {money(receipt.amount)}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {monthsText(receipt.months)}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {day(receipt.paymentDate)}
                      {receipt.method && ` · ${t(`fees.methods.${receipt.method}`)}`}
                      {receipt.description && ` · ${receipt.description}`}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {!counts && <Badge variant="muted">{t('fees.account.cancelled')}</Badge>}
                    {counts && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => onReceipt(receipt)}
                        title={t('fees.account.receipt')}
                      >
                        <Printer className="size-4 sm:mr-1.5" />
                        <span className="hidden sm:inline">{t('fees.account.receipt')}</span>
                      </Button>
                    )}
                    {counts && canManage && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8 text-muted-foreground hover:text-destructive"
                        title={t('fees.account.cancel')}
                        onClick={() => setToCancel(receipt)}
                      >
                        <Undo2 className="size-4" />
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <AlertDialog open={!!toCancel} onOpenChange={(open) => !open && setToCancel(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('fees.account.cancelTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('fees.account.cancelHelp', { amount: toCancel ? money(toCancel.amount) : '' })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('fees.collect.cancel')}</AlertDialogCancel>
            <Button
              variant="destructive"
              disabled={cancel.isPending}
              onClick={() =>
                toCancel && cancel.mutate(toCancel.id, { onSuccess: () => setToCancel(null) })
              }
            >
              {cancel.isPending && <Spinner />}
              {t('fees.account.cancelConfirm')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
