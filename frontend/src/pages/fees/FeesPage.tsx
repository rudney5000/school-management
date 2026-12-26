import { useMemo, useState } from 'react';
import { useParams } from '@tanstack/react-router';
import { Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from '@shared/lib';
import { useAppSelector } from '@shared/store/hooks';
import {
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Spinner,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/ui';
import { CurrencySwitch } from '@entities/currency';
import { selectRole } from '@features/auth/model/selectors';
import {
  CollectPaymentDialog,
  FeeItemsCard,
  FeeStatusBadge,
  StudentAccountDialog,
  StudentSearch,
  useReceiptPrinter,
} from '@features/fees-manage';
import { useClasses } from '@entities/class';
import {
  currentMonth,
  formatMoney,
  formatMonth,
  useClassFees,
  type FeeStatus,
} from '@entities/fee';

const COLLECTORS = ['admin', 'director', 'secretary', 'treasurer'];
const MANAGERS = ['admin', 'director', 'treasurer'];
const ALL = 'all';

type Collecting = { studentId: string; months?: string[]; currencyId?: string };

export default function FeesPage() {
  const { subSchoolId } = useParams({ strict: false }) as { subSchoolId?: string };
  const { t, locale } = useTranslation();
  const role = useAppSelector(selectRole);
  const canCollect = !!role && COLLECTORS.includes(role);
  const canManage = !!role && MANAGERS.includes(role);
  const printReceipt = useReceiptPrinter(subSchoolId);

  const { data: classes = [], isLoading: loadingClasses } = useClasses(subSchoolId);
  const [chosenClass, setChosenClass] = useState<string>();
  const classId = chosenClass ?? classes[0]?.id;

  // The year gives the fee lines and the months; the month chosen gives each student's situation.
  // A class may bill in several currencies: its list is read in one at a time.
  const [currencyId, setCurrencyId] = useState<string>();
  const year = useClassFees(classId, undefined, true, currencyId);
  const months = year.data?.months;
  const [chosenMonth, setChosenMonth] = useState<string>();
  const month = chosenMonth ?? (months?.includes(currentMonth()) ? currentMonth() : ALL);
  const monthData = useClassFees(
    classId,
    month === ALL ? undefined : month,
    month !== ALL,
    currencyId,
  );
  const data = month === ALL ? year.data : (monthData.data ?? year.data);
  const isLoading = year.isLoading;
  const isError = year.isError;

  const [filter, setFilter] = useState<FeeStatus | typeof ALL>(ALL);
  const [accountOf, setAccountOf] = useState<string | null>(null);
  const [collecting, setCollecting] = useState<Collecting | null>(null);

  const currency = data?.currency ?? '';
  const money = (amount: number) => formatMoney(amount, currency, locale);
  /** What is left to pay; a student who paid more than they owe has an advance instead. */
  const left = (balance: number) =>
    balance < 0 ? t('fees.credit', { amount: money(-balance) }) : money(balance);
  const rows = useMemo(
    () =>
      (month === ALL || monthData.data ? (data?.students ?? []) : []).filter(
        (s) => filter === ALL || s.status === filter,
      ),
    [data, filter, month, monthData.data],
  );
  const waitingForMonth = month !== ALL && monthData.isLoading;

  return (
    <div className="min-h-screen bg-secondary/40">
      <header className="sticky top-0 z-20 border-b bg-background">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6">
          <Wallet className="size-5 text-muted-foreground" aria-hidden />
          <h1 className="flex-1 text-lg font-bold tracking-tight sm:text-xl">{t('fees.title')}</h1>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <p className="text-sm text-muted-foreground">{t('fees.subtitle')}</p>

        {canCollect && <StudentSearch onSelect={setAccountOf} />}

        {loadingClasses ? (
          <div className="py-16 text-center">
            <Spinner />
          </div>
        ) : classes.length === 0 ? (
          <p className="py-16 text-center text-sm text-muted-foreground">{t('fees.noClass')}</p>
        ) : (
          <>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Select
                value={classId}
                onValueChange={(id) => {
                  setChosenClass(id);
                  setCurrencyId(undefined);
                }}
              >
                <SelectTrigger
                  className="w-full bg-background sm:w-72"
                  aria-label={t('fees.class')}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {classes.map((klass) => (
                    <SelectItem key={klass.id} value={klass.id}>
                      {klass.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {months && (
                <Select value={month} onValueChange={setChosenMonth}>
                  <SelectTrigger
                    className="w-full bg-background sm:w-56"
                    aria-label={t('fees.month.label')}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>{t('fees.month.all')}</SelectItem>
                    {months.map((m) => (
                      <SelectItem key={m} value={m}>
                        {formatMonth(m, locale)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>

            {isLoading ? (
              <div className="py-16 text-center">
                <Spinner />
              </div>
            ) : isError || !data ? (
              <p className="py-10 text-center text-sm text-destructive">{t('fees.loadFailed')}</p>
            ) : (
              <>
                <div className="grid gap-3 sm:grid-cols-3">
                  {(['due', 'paid', 'balance'] as const).map((key) => (
                    <div key={key} className="rounded-xl border bg-card p-4">
                      <p className="text-sm text-muted-foreground">{t(`fees.summary.${key}`)}</p>
                      <p className="mt-1 text-2xl font-bold tabular-nums">
                        {waitingForMonth ? '…' : money(data.totals[key])}
                      </p>
                    </div>
                  ))}
                </div>

                <CurrencySwitch
                  currencies={data.currencies}
                  value={data.currencyId}
                  onChange={setCurrencyId}
                />

                <FeeItemsCard
                  classId={data.class.id}
                  items={year.data?.items ?? data.items}
                  ownCurrency={data.currencies[0]}
                  canManage={canManage}
                />

                <section className="rounded-xl border bg-card">
                  <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
                    <h2 className="font-semibold">
                      {t('fees.table.title', { count: data.students.length })}
                    </h2>
                    <Select value={filter} onValueChange={(v) => setFilter(v as typeof filter)}>
                      <SelectTrigger className="w-44" aria-label={t('fees.filter.label')}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={ALL}>{t('fees.filter.all')}</SelectItem>
                        {(['unpaid', 'partial', 'paid'] as const).map((status) => (
                          <SelectItem key={status} value={status}>
                            {t(`fees.status.${status}`)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {waitingForMonth ? (
                    <div className="px-5 pb-6 text-center">
                      <Spinner />
                    </div>
                  ) : rows.length === 0 ? (
                    <p className="px-5 pb-6 text-sm text-muted-foreground">
                      {t(
                        data.students.length === 0 ? 'fees.table.noStudents' : 'fees.table.noMatch',
                      )}
                    </p>
                  ) : (
                    <>
                      {/* On a phone a row is a card: the amount left and the button stay in view. */}
                      <ul className="divide-y border-t sm:hidden">
                        {rows.map((student) => (
                          <li key={student.studentId} className="space-y-3 px-4 py-3">
                            <button
                              type="button"
                              className="flex w-full items-start justify-between gap-3 text-left"
                              onClick={() => setAccountOf(student.studentId)}
                            >
                              <span className="min-w-0 font-medium">
                                {student.firstName} {student.lastName}
                              </span>
                              <FeeStatusBadge status={student.status} />
                            </button>
                            <div className="flex items-center justify-between gap-3">
                              <div className="text-sm">
                                <p className="text-muted-foreground">{t('fees.summary.balance')}</p>
                                <p className="font-semibold tabular-nums">
                                  {left(student.balance)}
                                </p>
                              </div>
                              {canCollect && (
                                <Button
                                  size="sm"
                                  onClick={() =>
                                    setCollecting({
                                      studentId: student.studentId,
                                      months: month === ALL ? undefined : [month],
                                      currencyId: data.currencyId ?? undefined,
                                    })
                                  }
                                >
                                  {t('fees.table.collect')}
                                </Button>
                              )}
                            </div>
                          </li>
                        ))}
                      </ul>
                      <div className="hidden overflow-x-auto sm:block">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>{t('fees.table.student')}</TableHead>
                              <TableHead className="text-right">{t('fees.summary.due')}</TableHead>
                              <TableHead className="text-right">{t('fees.summary.paid')}</TableHead>
                              <TableHead className="text-right">
                                {t('fees.summary.balance')}
                              </TableHead>
                              <TableHead>{t('fees.table.status')}</TableHead>
                              {canCollect && <TableHead className="w-px" />}
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {rows.map((student) => (
                              <TableRow
                                key={student.studentId}
                                className="cursor-pointer"
                                onClick={() => setAccountOf(student.studentId)}
                              >
                                <TableCell className="font-medium">
                                  {student.firstName} {student.lastName}
                                </TableCell>
                                <TableCell className="text-right tabular-nums">
                                  {money(student.due)}
                                </TableCell>
                                <TableCell className="text-right tabular-nums">
                                  {money(student.paid)}
                                </TableCell>
                                <TableCell className="text-right font-medium tabular-nums">
                                  {left(student.balance)}
                                </TableCell>
                                <TableCell>
                                  <FeeStatusBadge status={student.status} />
                                </TableCell>
                                {canCollect && (
                                  <TableCell className="text-right">
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={(event) => {
                                        event.stopPropagation();
                                        setCollecting({
                                          studentId: student.studentId,
                                          months: month === ALL ? undefined : [month],
                                          currencyId: data.currencyId ?? undefined,
                                        });
                                      }}
                                    >
                                      {t('fees.table.collect')}
                                    </Button>
                                  </TableCell>
                                )}
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    </>
                  )}
                </section>
              </>
            )}
          </>
        )}
      </main>

      {accountOf && (
        <StudentAccountDialog
          studentId={accountOf}
          canCollect={canCollect}
          canManage={canManage}
          onClose={() => setAccountOf(null)}
          onCollect={(months, currencyId) =>
            setCollecting({ studentId: accountOf, months, currencyId })
          }
          onReceipt={(account, receipt) => printReceipt(account, receipt)}
        />
      )}

      {collecting && (
        <CollectPaymentDialog
          studentId={collecting.studentId}
          initialMonths={collecting.months}
          initialCurrencyId={collecting.currencyId}
          onClose={() => setCollecting(null)}
          onCollected={(result, account) => {
            setCollecting(null);
            toast.success(t('fees.collect.done'), {
              action: {
                label: t('fees.account.receipt'),
                onClick: () =>
                  printReceipt(
                    account,
                    {
                      id: result.receiptId,
                      amount: result.amount,
                      months: result.months,
                      paymentDate: result.paymentDate,
                      method: result.method,
                      description: result.description,
                    },
                    result.balance,
                  ),
              },
            });
          }}
        />
      )}
    </div>
  );
}
