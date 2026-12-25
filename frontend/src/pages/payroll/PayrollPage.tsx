import { useState } from 'react';
import { useParams } from '@tanstack/react-router';
import {
  Ban,
  Banknote,
  ChevronLeft,
  ChevronRight,
  FileText,
  HandCoins,
  Pencil,
} from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from '@shared/lib';
import {
  Badge,
  Button,
  Spinner,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/ui';
import { CancelPayrollDialog, EditPayrollDialog, PayPayrollDialog } from '@features/payroll-manage';
import { formatMoney } from '@entities/fee';
import {
  downloadIssuedDocument,
  useIssuedDocuments,
  useIssuePayslip,
} from '@entities/issued-document';
import { CurrencySwitch } from '@entities/currency';
import { useOpenMonth, usePayroll, type PayrollLine, type PayrollStatus } from '@entities/payroll';

const STATUS_VARIANT = { PENDING: 'blue', PAID: 'success', CANCELLED: 'muted' } as const;

const currentMonth = () => new Date().toLocaleDateString('en-CA').slice(0, 7);

/** The month before or after `month` (`YYYY-MM`). */
function shiftMonth(month: string, delta: number): string {
  const [year, number] = month.split('-').map(Number) as [number, number];
  const at = new Date(Date.UTC(year, number - 1 + delta, 1));
  return `${at.getUTCFullYear()}-${String(at.getUTCMonth() + 1).padStart(2, '0')}`;
}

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

function StatusBadge({ status }: { status: PayrollStatus }) {
  const { t } = useTranslation();
  return <Badge variant={STATUS_VARIANT[status]}>{t(`payroll.status.${status}`)}</Badge>;
}

export default function PayrollPage() {
  const { t, locale } = useTranslation();
  const { subSchoolId } = useParams({ strict: false }) as { subSchoolId?: string };
  const [month, setMonth] = useState(currentMonth());
  // The pay of a month is read in one currency at a time.
  const [currencyId, setCurrencyId] = useState<string>();
  const payroll = usePayroll(month, currencyId);
  const open = useOpenMonth();

  const [editing, setEditing] = useState<PayrollLine | null>(null);
  const [paying, setPaying] = useState<PayrollLine | null>(null);
  const [cancelling, setCancelling] = useState<PayrollLine | null>(null);

  // The payslips already issued: one is given again rather than numbered twice.
  const payslips = useIssuedDocuments(subSchoolId, { documentType: 'payslip' });
  const issuePayslip = useIssuePayslip();
  const [workingOn, setWorkingOn] = useState<string | null>(null);
  const payslipOf = (line: PayrollLine) =>
    (payslips.data ?? []).find((doc) => doc.subjectId === line.id && doc.status === 'issued');
  const giveEmployeePayslip = async (line: PayrollLine) => {
    if (!subSchoolId) return;
    setWorkingOn(line.id);
    try {
      const doc =
        payslipOf(line) ?? (await issuePayslip.mutateAsync({ subSchoolId, payrollId: line.id }));
      await downloadIssuedDocument(doc);
    } catch (error) {
      toast.error(
        error instanceof Error && error.message ? error.message : t('payroll.payslip.failed'),
      );
    } finally {
      setWorkingOn(null);
    }
  };

  const data = payroll.data;
  const currency = data?.currency ?? '';
  const money = (amount: number) => formatMoney(amount, currency, locale);
  const monthLabel = new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${month}-01T00:00:00Z`));

  const openMonth = () =>
    open.mutate(month, {
      onSuccess: ({ created }) =>
        toast.success(
          created > 0 ? t('payroll.open.done', { count: created }) : t('payroll.open.nothing'),
        ),
    });

  return (
    <div className="min-h-screen bg-secondary/40">
      <header className="sticky top-0 z-20 border-b bg-background">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6">
          <HandCoins className="size-5 text-muted-foreground" aria-hidden />
          <h1 className="flex-1 text-lg font-bold tracking-tight sm:text-xl">
            {t('payroll.title')}
          </h1>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <p className="text-sm text-muted-foreground">{t('payroll.subtitle')}</p>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              aria-label={t('payroll.month.previous')}
              onClick={() => setMonth(shiftMonth(month, -1))}
            >
              <ChevronLeft className="size-4" />
            </Button>
            <p className="min-w-40 text-center font-semibold capitalize">{monthLabel}</p>
            <Button
              variant="outline"
              size="icon"
              aria-label={t('payroll.month.next')}
              onClick={() => setMonth(shiftMonth(month, 1))}
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>
          <Button variant="outline" onClick={() => setMonth(currentMonth())}>
            {t('payroll.month.current')}
          </Button>
          <Button className="sm:ml-auto" onClick={openMonth} disabled={open.isPending}>
            {open.isPending && <Spinner />}
            {t('payroll.open.button')}
          </Button>
        </div>

        {data && (
          <CurrencySwitch
            currencies={data.currencies}
            value={data.currencyId}
            onChange={setCurrencyId}
          />
        )}

        {payroll.isLoading ? (
          <div className="py-16 text-center">
            <Spinner />
          </div>
        ) : payroll.isError || !data ? (
          <p className="py-10 text-center text-sm text-destructive">{t('payroll.loadFailed')}</p>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Figure label={t('payroll.summary.net')} value={money(data.totals.net)} />
              <Figure label={t('payroll.summary.paid')} value={money(data.totals.paid)} />
              <Figure
                label={t('payroll.summary.pending')}
                value={money(data.totals.pending)}
                strong
              />
            </div>

            <section className="rounded-xl border bg-card">
              {data.lines.length === 0 ? (
                <p className="p-6 text-sm text-muted-foreground">{t('payroll.empty')}</p>
              ) : (
                <Table>
                  <TableHeader className="hidden sm:table-header-group">
                    <TableRow>
                      <TableHead>{t('payroll.columns.person')}</TableHead>
                      <TableHead className="hidden text-right sm:table-cell">
                        {t('payroll.columns.base')}
                      </TableHead>
                      <TableHead className="hidden text-right sm:table-cell">
                        {t('payroll.columns.bonus')}
                      </TableHead>
                      <TableHead className="hidden text-right sm:table-cell">
                        {t('payroll.columns.deduction')}
                      </TableHead>
                      <TableHead className="text-right">{t('payroll.columns.net')}</TableHead>
                      <TableHead className="hidden sm:table-cell">
                        {t('payroll.columns.status')}
                      </TableHead>
                      <TableHead className="w-28" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.lines.map((line) => (
                      <TableRow
                        key={line.id}
                        className={`grid grid-cols-[1fr_auto] items-start gap-x-3 sm:table-row ${
                          line.status === 'CANCELLED' ? 'opacity-60' : ''
                        }`}
                      >
                        <TableCell className="block whitespace-normal sm:table-cell">
                          <span className="font-medium">{line.name}</span>
                          <p className="text-xs text-muted-foreground">
                            {line.kind === 'teacher'
                              ? t('payroll.kinds.teacher')
                              : (line.jobTitle ?? t('payroll.kinds.worker'))}
                            {line.baseAmount === 0 && line.status === 'PENDING' && (
                              <span className="text-destructive"> · {t('payroll.noSalary')}</span>
                            )}
                          </p>
                          {line.cancelReason && (
                            <p className="text-xs text-muted-foreground">
                              {t('payroll.cancelledFor', { reason: line.cancelReason })}
                            </p>
                          )}
                          {/* On a phone the detail goes under the name: a column for each would
                              push the net and the actions out of the screen. */}
                          <p className="text-xs text-muted-foreground sm:hidden">
                            {[
                              `${t('payroll.columns.base')} ${money(line.baseAmount)}`,
                              line.bonus > 0 &&
                                `${t('payroll.columns.bonus')} ${money(line.bonus)}`,
                              line.deduction > 0 &&
                                `${t('payroll.columns.deduction')} ${money(line.deduction)}`,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                          <div className="mt-1 sm:hidden">
                            <StatusBadge status={line.status} />
                          </div>
                        </TableCell>
                        <TableCell className="hidden text-right tabular-nums sm:table-cell">
                          {money(line.baseAmount)}
                        </TableCell>
                        <TableCell className="hidden text-right tabular-nums sm:table-cell">
                          {line.bonus > 0 ? money(line.bonus) : '—'}
                        </TableCell>
                        <TableCell className="hidden text-right tabular-nums sm:table-cell">
                          {line.deduction > 0 ? money(line.deduction) : '—'}
                        </TableCell>
                        <TableCell className="block text-right font-medium tabular-nums sm:table-cell">
                          {money(line.amount)}
                        </TableCell>
                        <TableCell className="hidden sm:table-cell">
                          <StatusBadge status={line.status} />
                        </TableCell>
                        <TableCell className="col-span-2 block sm:table-cell">
                          <div className="flex justify-end gap-1">
                            {line.status === 'PENDING' && (
                              <>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="size-8 text-muted-foreground"
                                  title={t('payroll.actions.edit')}
                                  onClick={() => setEditing(line)}
                                >
                                  <Pencil className="size-4" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="size-8 text-muted-foreground hover:text-emerald-700"
                                  title={t('payroll.actions.pay')}
                                  disabled={line.amount <= 0}
                                  onClick={() => setPaying(line)}
                                >
                                  <Banknote className="size-4" />
                                </Button>
                              </>
                            )}
                            {line.status === 'PAID' && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="size-8 text-muted-foreground hover:text-primary"
                                title={t('payroll.actions.payslip')}
                                disabled={workingOn === line.id}
                                onClick={() => void giveEmployeePayslip(line)}
                              >
                                {workingOn === line.id ? (
                                  <Spinner />
                                ) : (
                                  <FileText className="size-4" />
                                )}
                              </Button>
                            )}
                            {line.status !== 'CANCELLED' && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="size-8 text-muted-foreground hover:text-destructive"
                                title={t('payroll.actions.cancel')}
                                onClick={() => setCancelling(line)}
                              >
                                <Ban className="size-4" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </section>
          </>
        )}
      </main>

      <EditPayrollDialog
        line={editing}
        currency={currency}
        ownCurrencyId={data?.currencies[0]?.id ?? null}
        onClose={() => setEditing(null)}
      />
      <PayPayrollDialog line={paying} currency={currency} onClose={() => setPaying(null)} />
      <CancelPayrollDialog line={cancelling} onClose={() => setCancelling(null)} />
    </div>
  );
}
