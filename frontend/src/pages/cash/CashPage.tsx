import { useState } from 'react';
import { Ban, Banknote, Download } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from '@shared/lib';
import { useAppSelector } from '@shared/store/hooks';
import {
  Button,
  Input,
  Label,
  Spinner,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/ui';
import { selectRole } from '@features/auth/model/selectors';
import { ExpenseForm, VoidExpenseDialog } from '@features/cash-manage';
import {
  EXPENSE_CATEGORIES,
  useDownloadJournalSheet,
  useExpenses,
  useJournal,
  type Expense,
  type ReceiptMethod,
} from '@entities/cash';
import { CurrencySwitch } from '@entities/currency';
import { formatMoney } from '@entities/fee';

const MANAGERS = ['admin', 'director', 'treasurer'];
const METHODS: ReceiptMethod[] = ['CASH', 'MOBILE_MONEY', 'BANK_TRANSFER', 'OTHER', 'UNSPECIFIED'];

const today = () => new Date().toLocaleDateString('en-CA');
const firstOfMonth = () => `${today().slice(0, 8)}01`;
const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000;

/** One figure of the journal, with what it is. */
function Figure({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className={strong ? 'mt-1 text-xl font-bold tabular-nums' : 'mt-1 text-xl tabular-nums'}>
        {value}
      </p>
    </div>
  );
}

/** A short list of labelled amounts: the rows that are not zero. */
function Breakdown({
  title,
  rows,
  empty,
}: {
  title: string;
  rows: { label: string; value: string }[];
  empty: string;
}) {
  return (
    <section className="rounded-xl border bg-card p-4 sm:p-5">
      <h2 className="font-semibold">{title}</h2>
      {rows.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="mt-3 divide-y">
          {rows.map((row) => (
            <li key={row.label} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span>{row.label}</span>
              <span className="font-medium tabular-nums">{row.value}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function CashPage() {
  const { t, locale } = useTranslation();
  const role = useAppSelector(selectRole);
  const canVoid = !!role && MANAGERS.includes(role);

  const [from, setFrom] = useState(firstOfMonth());
  const [to, setTo] = useState(today());
  const valid = from !== '' && to !== '' && from <= to && daysBetween(from, to) < 366;

  // A journal is kept in one currency: money of two currencies is never added up.
  const [currencyId, setCurrencyId] = useState<string>();
  const journal = useJournal(valid ? from : undefined, valid ? to : undefined, currencyId);
  const expenses = useExpenses(valid ? from : undefined, valid ? to : undefined, currencyId);
  const download = useDownloadJournalSheet();
  const [toVoid, setToVoid] = useState<Expense | null>(null);

  const data = journal.data;
  const currency = data?.currency ?? '';
  const money = (amount: number) => formatMoney(amount, currency, locale);
  const exportSheet = () =>
    download.mutate(
      { from, to, locale, currencyId },
      { onError: () => toast.error(t('cash.exportFailed')) },
    );

  return (
    <div className="min-h-screen bg-secondary/40">
      <header className="sticky top-0 z-20 border-b bg-background">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6">
          <Banknote className="size-5 text-muted-foreground" aria-hidden />
          <h1 className="flex-1 text-lg font-bold tracking-tight sm:text-xl">{t('cash.title')}</h1>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <p className="text-sm text-muted-foreground">{t('cash.subtitle')}</p>

        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
          <div className="space-y-1.5">
            <Label htmlFor="cash-from">{t('cash.period.from')}</Label>
            <Input
              id="cash-from"
              type="date"
              value={from}
              className="bg-background sm:w-44"
              onChange={(e) => setFrom(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cash-to">{t('cash.period.to')}</Label>
            <Input
              id="cash-to"
              type="date"
              value={to}
              className="bg-background sm:w-44"
              onChange={(e) => setTo(e.target.value)}
            />
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setFrom(today());
                setTo(today());
              }}
            >
              {t('cash.period.today')}
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setFrom(firstOfMonth());
                setTo(today());
              }}
            >
              {t('cash.period.month')}
            </Button>
          </div>
          <Button
            variant="outline"
            className="sm:ml-auto"
            onClick={exportSheet}
            disabled={!data || download.isPending}
          >
            {download.isPending ? <Spinner /> : <Download className="size-4" aria-hidden />}
            {t('cash.export')}
          </Button>
        </div>

        {data && (
          <CurrencySwitch
            currencies={data.currencies}
            value={data.currencyId}
            onChange={setCurrencyId}
          />
        )}

        {!valid ? (
          <p className="py-10 text-center text-sm text-destructive">{t('cash.invalidPeriod')}</p>
        ) : journal.isLoading ? (
          <div className="py-16 text-center">
            <Spinner />
          </div>
        ) : journal.isError || !data ? (
          <p className="py-10 text-center text-sm text-destructive">{t('cash.loadFailed')}</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <Figure label={t('cash.summary.opening')} value={money(data.opening)} />
              <Figure label={t('cash.summary.receipts')} value={money(data.receipts.total)} />
              <Figure label={t('cash.summary.expenses')} value={money(data.expenses.total)} />
              <Figure label={t('cash.summary.closing')} value={money(data.closing)} strong />
              <Figure label={t('cash.summary.cash')} value={money(data.cash.closing)} strong />
            </div>
          </>
        )}

        <ExpenseForm currency={currency} currencyId={data?.currencyId ?? undefined} />

        {valid && (
          <section className="rounded-xl border bg-card">
            <h2 className="p-4 font-semibold sm:p-5">{t('cash.list.title')}</h2>
            {expenses.isLoading ? (
              <div className="pb-8 text-center">
                <Spinner />
              </div>
            ) : (expenses.data ?? []).length === 0 ? (
              <p className="px-4 pb-6 text-sm text-muted-foreground sm:px-5">
                {t('cash.list.empty')}
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="hidden sm:table-cell">{t('cash.form.date')}</TableHead>
                    <TableHead className="hidden sm:table-cell">
                      {t('cash.form.category')}
                    </TableHead>
                    <TableHead>{t('cash.form.label')}</TableHead>
                    <TableHead className="hidden sm:table-cell">{t('cash.form.method')}</TableHead>
                    <TableHead className="text-right">{t('cash.form.amount')}</TableHead>
                    {canVoid && <TableHead className="w-10" />}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(expenses.data ?? []).map((expense) => (
                    <TableRow key={expense.id}>
                      <TableCell className="hidden whitespace-nowrap sm:table-cell">
                        {expense.expenseDate}
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        {t(`cash.categories.${expense.category}`)}
                      </TableCell>
                      <TableCell className="whitespace-normal">
                        {expense.label}
                        {/* On a phone the day and the category sit under the label: columns of
                            their own would push the amount out of the screen. */}
                        <p className="text-xs text-muted-foreground sm:hidden">
                          {[
                            expense.expenseDate,
                            t(`cash.categories.${expense.category}`),
                            expense.payee,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                        {expense.payee && (
                          <p className="hidden text-xs text-muted-foreground sm:block">
                            {expense.payee}
                          </p>
                        )}
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        {t(`fees.methods.${expense.method}`)}
                      </TableCell>
                      <TableCell className="text-right font-medium tabular-nums">
                        {money(expense.amount)}
                      </TableCell>
                      {canVoid && (
                        <TableCell>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-8 text-muted-foreground hover:text-destructive"
                            title={t('cash.void.action')}
                            onClick={() => setToVoid(expense)}
                          >
                            <Ban className="size-4" />
                          </Button>
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </section>
        )}

        {valid && data && (
          <>
            <section className="rounded-xl border bg-card">
              <h2 className="p-4 font-semibold sm:p-5">{t('cash.days.title')}</h2>
              {data.days.length === 0 ? (
                <p className="px-4 pb-6 text-sm text-muted-foreground sm:px-5">
                  {t('cash.days.empty')}
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('cash.form.date')}</TableHead>
                      <TableHead className="hidden text-right sm:table-cell">
                        {t('cash.summary.receipts')}
                      </TableHead>
                      <TableHead className="hidden text-right sm:table-cell">
                        {t('cash.summary.expenses')}
                      </TableHead>
                      <TableHead className="text-right">{t('cash.days.balance')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.days.map((day) => (
                      <TableRow key={day.date}>
                        <TableCell className="whitespace-normal">
                          <span className="whitespace-nowrap">{day.date}</span>
                          <p className="text-xs text-muted-foreground sm:hidden">
                            {`${t('cash.summary.receipts')} ${money(day.receipts)} · ${t('cash.summary.expenses')} ${money(day.expenses)}`}
                          </p>
                        </TableCell>
                        <TableCell className="hidden text-right tabular-nums sm:table-cell">
                          {money(day.receipts)}
                        </TableCell>
                        <TableCell className="hidden text-right tabular-nums sm:table-cell">
                          {money(day.expenses)}
                        </TableCell>
                        <TableCell className="text-right font-medium tabular-nums">
                          {money(day.balance)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </section>

            <div className="grid gap-6 md:grid-cols-2">
              <Breakdown
                title={t('cash.byMethod')}
                empty={t('cash.days.empty')}
                rows={METHODS.filter((m) => data.receipts.byMethod[m] !== 0).map((m) => ({
                  label: m === 'UNSPECIFIED' ? t('cash.unspecified') : t(`fees.methods.${m}`),
                  value: money(data.receipts.byMethod[m]),
                }))}
              />
              <Breakdown
                title={t('cash.byCategory')}
                empty={t('cash.days.empty')}
                rows={EXPENSE_CATEGORIES.filter((c) => data.expenses.byCategory[c] !== 0).map(
                  (c) => ({
                    label: t(`cash.categories.${c}`),
                    value: money(data.expenses.byCategory[c]),
                  }),
                )}
              />
            </div>
          </>
        )}
      </main>

      <VoidExpenseDialog expense={toVoid} onClose={() => setToVoid(null)} />
    </div>
  );
}
