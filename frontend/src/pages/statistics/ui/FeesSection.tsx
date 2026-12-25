import { useState } from 'react';
import { Download } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from '@shared/lib';
import {
  Button,
  Spinner,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/ui';
import { CurrencySwitch } from '@entities/currency';
import { formatMoney } from '@entities/fee';
import { useDownloadFeesSheet, useFeeStatistics } from '@entities/statistics';

const cell = 'text-right tabular-nums';

/** What the classes owe in school fees over the school year, and what was received. */
export function FeesSection({ year }: { year: string }) {
  const { t, locale } = useTranslation();
  // A collection is read in one currency: money of two currencies is never added up.
  const [currencyId, setCurrencyId] = useState<string>();
  const { data, isLoading, isError } = useFeeStatistics(year, currencyId);
  const download = useDownloadFeesSheet();
  const exportSheet = () =>
    download.mutate(
      { year, locale, currencyId },
      { onError: () => toast.error(t('statistics.exportFailed')) },
    );

  const money = (amount: number) => formatMoney(amount, data?.currency ?? '', locale);
  const rate = (value: number | null) => (value === null ? '–' : `${value} %`);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-lg font-bold tracking-tight">{t('statistics.fees.title')}</h2>
          <p className="text-sm text-muted-foreground">{t('statistics.fees.subtitle')}</p>
        </div>
        <Button
          variant="outline"
          onClick={exportSheet}
          disabled={!data || data.totals.students === 0 || download.isPending}
        >
          {download.isPending ? <Spinner /> : <Download className="size-4" aria-hidden />}
          {t('statistics.export')}
        </Button>
      </div>

      {data && (
        <CurrencySwitch
          currencies={data.currencies}
          value={data.currencyId}
          onChange={setCurrencyId}
        />
      )}

      {isLoading ? (
        <div className="py-10 text-center">
          <Spinner />
        </div>
      ) : isError || !data ? (
        <p className="py-6 text-center text-sm text-destructive">
          {t('statistics.fees.loadFailed')}
        </p>
      ) : data.totals.students === 0 ? (
        <p className="rounded-xl border bg-card p-5 text-sm text-muted-foreground">
          {t('statistics.fees.none', { year: data.schoolYear })}
        </p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="rounded-xl border bg-card p-4">
              <p className="text-sm text-muted-foreground">{t('statistics.fees.rate')}</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {rate(data.totals.collectionRate)}
              </p>
            </div>
            <div className="rounded-xl border bg-card p-4">
              <p className="text-sm text-muted-foreground">{t('statistics.fees.collected')}</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">{money(data.totals.received)}</p>
            </div>
            <div className="rounded-xl border bg-card p-4">
              <p className="text-sm text-muted-foreground">{t('statistics.fees.due')}</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">{money(data.totals.due)}</p>
            </div>
            <div className="rounded-xl border bg-card p-4">
              <p className="text-sm text-muted-foreground">{t('statistics.fees.balance')}</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">{money(data.totals.balance)}</p>
            </div>
          </div>

          <section className="rounded-xl border bg-card">
            <h3 className="p-4 font-semibold sm:p-5">{t('statistics.byClass')}</h3>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('statistics.class')}</TableHead>
                  <TableHead className="text-right">{t('statistics.fees.students')}</TableHead>
                  <TableHead className="text-right">{t('statistics.fees.paid')}</TableHead>
                  <TableHead className="text-right">{t('statistics.fees.partial')}</TableHead>
                  <TableHead className="text-right">{t('statistics.fees.unpaid')}</TableHead>
                  <TableHead className="text-right">{t('statistics.fees.collected')}</TableHead>
                  <TableHead className="text-right">{t('statistics.fees.due')}</TableHead>
                  <TableHead className="text-right">{t('statistics.fees.rate')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.byClass.map((row) => (
                  <TableRow key={row.classId}>
                    <TableCell className="font-medium">{row.name}</TableCell>
                    <TableCell className={cell}>{row.students}</TableCell>
                    <TableCell className={cell}>{row.paid}</TableCell>
                    <TableCell className={cell}>{row.partial}</TableCell>
                    <TableCell className={cell}>{row.unpaid}</TableCell>
                    <TableCell className={cell}>{money(row.received)}</TableCell>
                    <TableCell className={cell}>{money(row.due)}</TableCell>
                    <TableCell className={`${cell} font-semibold`}>
                      {rate(row.collectionRate)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </section>
        </>
      )}
    </div>
  );
}
