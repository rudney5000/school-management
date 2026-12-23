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
import { formatMonth } from '@entities/fee';
import {
  useAttendanceStatistics,
  useDownloadAttendanceSheet,
  type AttendanceCounts,
} from '@entities/statistics';

const cell = 'text-right tabular-nums';

const rate = (counts: AttendanceCounts) =>
  counts.presenceRate === null ? '–' : `${counts.presenceRate} %`;

function Counts({ counts }: { counts: AttendanceCounts }) {
  return (
    <>
      <TableCell className={cell}>{counts.present}</TableCell>
      <TableCell className={cell}>{counts.absent}</TableCell>
      <TableCell className={cell}>{counts.late}</TableCell>
      <TableCell className={cell}>{counts.excused}</TableCell>
      <TableCell className={`${cell} font-semibold`}>{rate(counts)}</TableCell>
    </>
  );
}

function CountHeads({ first }: { first: string }) {
  const { t } = useTranslation();
  return (
    <TableHeader>
      <TableRow>
        <TableHead>{first}</TableHead>
        <TableHead className="text-right">{t('statistics.attendance.present')}</TableHead>
        <TableHead className="text-right">{t('statistics.attendance.absent')}</TableHead>
        <TableHead className="text-right">{t('statistics.attendance.late')}</TableHead>
        <TableHead className="text-right">{t('statistics.attendance.excused')}</TableHead>
        <TableHead className="text-right">{t('statistics.attendance.rate')}</TableHead>
      </TableRow>
    </TableHeader>
  );
}

/** The attendance of the students over a school year: by class and by month. */
export function AttendanceSection({ year }: { year: string }) {
  const { t, locale } = useTranslation();
  const { data, isLoading, isError } = useAttendanceStatistics(year);
  const download = useDownloadAttendanceSheet();
  const exportSheet = () =>
    download.mutate({ year, locale }, { onError: () => toast.error(t('statistics.exportFailed')) });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-lg font-bold tracking-tight">{t('statistics.attendance.title')}</h2>
          <p className="text-sm text-muted-foreground">{t('statistics.attendance.subtitle')}</p>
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
          {t('statistics.attendance.loadFailed')}
        </p>
      ) : data.totals.total === 0 ? (
        <p className="rounded-xl border bg-card p-5 text-sm text-muted-foreground">
          {t('statistics.attendance.none', { year: data.schoolYear })}
        </p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="rounded-xl border bg-card p-4">
              <p className="text-sm text-muted-foreground">{t('statistics.attendance.rate')}</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">{rate(data.totals)}</p>
            </div>
            {(['absent', 'late', 'excused'] as const).map((key) => (
              <div key={key} className="rounded-xl border bg-card p-4">
                <p className="text-sm text-muted-foreground">{t(`statistics.attendance.${key}`)}</p>
                <p className="mt-1 text-2xl font-bold tabular-nums">{data.totals[key]}</p>
              </div>
            ))}
          </div>

          <section className="rounded-xl border bg-card">
            <h3 className="p-4 font-semibold sm:p-5">{t('statistics.byClass')}</h3>
            <Table>
              <CountHeads first={t('statistics.class')} />
              <TableBody>
                {data.byClass.map((row) => (
                  <TableRow key={row.classId}>
                    <TableCell className="font-medium">{row.name}</TableCell>
                    <Counts counts={row} />
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </section>

          <section className="rounded-xl border bg-card">
            <h3 className="p-4 font-semibold sm:p-5">{t('statistics.attendance.byMonth')}</h3>
            <Table>
              <CountHeads first={t('statistics.attendance.month')} />
              <TableBody>
                {data.byMonth.map((row) => (
                  <TableRow key={row.month}>
                    <TableCell className="font-medium">{formatMonth(row.month, locale)}</TableCell>
                    <Counts counts={row} />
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
