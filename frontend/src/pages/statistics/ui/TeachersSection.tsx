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
import {
  useDownloadTeachersSheet,
  useTeacherStatistics,
  type ContractType,
} from '@entities/statistics';

const cell = 'text-right tabular-nums';

/** The teaching staff as it is today, with each teacher's attendance over the school year. */
export function TeachersSection({ year }: { year: string }) {
  const { t, locale } = useTranslation();
  const { data, isLoading, isError } = useTeacherStatistics(year);
  const download = useDownloadTeachersSheet();
  const exportSheet = () =>
    download.mutate({ year, locale }, { onError: () => toast.error(t('statistics.exportFailed')) });

  const contract = (type: ContractType | null) =>
    type === null
      ? t('statistics.teachers.noContract')
      : t(`statistics.teachers.contractTypes.${type}`);
  const rate = (value: number | null) => (value === null ? '–' : `${value} %`);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-lg font-bold tracking-tight">{t('statistics.teachers.title')}</h2>
          <p className="text-sm text-muted-foreground">{t('statistics.teachers.subtitle')}</p>
        </div>
        <Button
          variant="outline"
          onClick={exportSheet}
          disabled={!data || data.totals.total === 0 || download.isPending}
        >
          {download.isPending ? <Spinner /> : <Download className="size-4" aria-hidden />}
          {t('statistics.export')}
        </Button>
      </div>

      {isLoading ? (
        <div className="py-10 text-center">
          <Spinner />
        </div>
      ) : isError || !data ? (
        <p className="py-6 text-center text-sm text-destructive">
          {t('statistics.teachers.loadFailed')}
        </p>
      ) : data.totals.total === 0 ? (
        <p className="rounded-xl border bg-card p-5 text-sm text-muted-foreground">
          {t('statistics.teachers.none')}
        </p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="rounded-xl border bg-card p-4">
              <p className="text-sm text-muted-foreground">{t('statistics.teachers.headcount')}</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">{data.totals.total}</p>
              <p className="text-xs text-muted-foreground">
                {t('statistics.female')} {data.totals.female} · {t('statistics.male')}{' '}
                {data.totals.male}
              </p>
            </div>
            <div className="rounded-xl border bg-card p-4">
              <p className="text-sm text-muted-foreground">
                {t('statistics.teachers.weeklyHours')}
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums">{data.totals.weeklyHours}</p>
            </div>
            <div className="rounded-xl border bg-card p-4">
              <p className="text-sm text-muted-foreground">
                {t('statistics.teachers.averageExperience')}
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {data.totals.averageExperience === null
                  ? '–'
                  : t('statistics.teachers.years', { count: data.totals.averageExperience })}
              </p>
            </div>
            <div className="rounded-xl border bg-card p-4">
              <p className="text-sm text-muted-foreground">{t('statistics.teachers.rate')}</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {rate(data.attendance.presenceRate)}
              </p>
            </div>
          </div>

          <section className="rounded-xl border bg-card">
            <h3 className="p-4 font-semibold sm:p-5">{t('statistics.teachers.byContract')}</h3>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('statistics.teachers.contract')}</TableHead>
                  <TableHead className="text-right">{t('statistics.female')}</TableHead>
                  <TableHead className="text-right">{t('statistics.male')}</TableHead>
                  <TableHead className="text-right">{t('statistics.total')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.byContract.map((row) => (
                  <TableRow key={row.contractType ?? 'none'}>
                    <TableCell className="font-medium">{contract(row.contractType)}</TableCell>
                    <TableCell className={cell}>{row.female}</TableCell>
                    <TableCell className={cell}>{row.male}</TableCell>
                    <TableCell className={`${cell} font-semibold`}>{row.total}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </section>

          <section className="rounded-xl border bg-card">
            <h3 className="p-4 font-semibold sm:p-5">{t('statistics.teachers.list')}</h3>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('statistics.teachers.teacher')}</TableHead>
                  <TableHead>{t('statistics.teachers.contract')}</TableHead>
                  <TableHead className="text-right">{t('statistics.teachers.hours')}</TableHead>
                  <TableHead className="text-right">{t('statistics.teachers.classes')}</TableHead>
                  <TableHead className="text-right">{t('statistics.teachers.rate')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.teachers.map((row) => (
                  <TableRow key={row.teacherId}>
                    <TableCell className="font-medium">{row.name}</TableCell>
                    <TableCell>{contract(row.contractType)}</TableCell>
                    <TableCell className={cell}>{row.weeklyHours ?? '–'}</TableCell>
                    <TableCell className={cell}>{row.classes}</TableCell>
                    <TableCell className={`${cell} font-semibold`}>
                      {rate(row.attendance.presenceRate)}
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
