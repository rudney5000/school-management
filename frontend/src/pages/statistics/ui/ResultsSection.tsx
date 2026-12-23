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
import { formatResult } from '@entities/promotion';
import {
  useDownloadResultSheet,
  useResultStatistics,
  type ResultCounts,
  type ResultStatistics,
} from '@entities/statistics';

const cell = 'text-right tabular-nums';

function Counts({ counts, scale }: { counts: ResultCounts; scale: ResultStatistics['scale'] }) {
  return (
    <>
      <TableCell className={cell}>{counts.students}</TableCell>
      <TableCell className={cell}>{counts.graded}</TableCell>
      <TableCell className={cell}>{counts.passed}</TableCell>
      <TableCell className={cell}>{counts.failed}</TableCell>
      <TableCell className={cell}>
        {counts.averagePercent === null ? '–' : formatResult(counts.averagePercent, scale.display)}
      </TableCell>
      <TableCell className={`${cell} font-semibold`}>
        {counts.passRate === null ? '–' : `${counts.passRate} %`}
      </TableCell>
    </>
  );
}

function CountHeads({ first }: { first: string }) {
  const { t } = useTranslation();
  return (
    <TableHeader>
      <TableRow>
        <TableHead>{first}</TableHead>
        <TableHead className="text-right">{t('statistics.results.students')}</TableHead>
        <TableHead className="text-right">{t('statistics.results.graded')}</TableHead>
        <TableHead className="text-right">{t('statistics.results.passed')}</TableHead>
        <TableHead className="text-right">{t('statistics.results.failed')}</TableHead>
        <TableHead className="text-right">{t('statistics.results.average')}</TableHead>
        <TableHead className="text-right">{t('statistics.results.passRate')}</TableHead>
      </TableRow>
    </TableHeader>
  );
}

/** How each class did over a school year: who reached the pass mark, and the average. */
export function ResultsSection({ year }: { year: string }) {
  const { t, locale } = useTranslation();
  const { data, isLoading, isError } = useResultStatistics(year);
  const download = useDownloadResultSheet();
  const exportSheet = () =>
    download.mutate({ year, locale }, { onError: () => toast.error(t('statistics.exportFailed')) });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-lg font-bold tracking-tight">{t('statistics.results.title')}</h2>
          <p className="text-sm text-muted-foreground">
            {t('statistics.results.subtitle', { mark: data?.scale.passPercent ?? '' })}
          </p>
        </div>
        <Button
          variant="outline"
          onClick={exportSheet}
          disabled={!data || data.totals.graded === 0 || download.isPending}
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
          {t('statistics.results.loadFailed')}
        </p>
      ) : data.totals.graded === 0 ? (
        <p className="rounded-xl border bg-card p-5 text-sm text-muted-foreground">
          {t('statistics.results.none', { year: data.schoolYear })}
        </p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="rounded-xl border bg-card p-4">
              <p className="text-sm text-muted-foreground">{t('statistics.results.passRate')}</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">{data.totals.passRate} %</p>
            </div>
            <div className="rounded-xl border bg-card p-4">
              <p className="text-sm text-muted-foreground">{t('statistics.results.average')}</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {formatResult(data.totals.averagePercent ?? 0, data.scale.display)}
              </p>
            </div>
            {(['passed', 'failed'] as const).map((key) => (
              <div key={key} className="rounded-xl border bg-card p-4">
                <p className="text-sm text-muted-foreground">{t(`statistics.results.${key}`)}</p>
                <p className="mt-1 text-2xl font-bold tabular-nums">{data.totals[key]}</p>
              </div>
            ))}
          </div>

          <section className="rounded-xl border bg-card">
            <h3 className="p-4 font-semibold sm:p-5">{t('statistics.byLevel')}</h3>
            <Table>
              <CountHeads first={t('statistics.level')} />
              <TableBody>
                {data.byLevel.map((row) => (
                  <TableRow key={row.gradeLevel ?? 'none'}>
                    <TableCell className="font-medium">
                      {row.gradeLevel ?? t('statistics.noLevel')}
                    </TableCell>
                    <Counts counts={row} scale={data.scale} />
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </section>

          <section className="rounded-xl border bg-card">
            <h3 className="p-4 font-semibold sm:p-5">{t('statistics.byClass')}</h3>
            <Table>
              <CountHeads first={t('statistics.class')} />
              <TableBody>
                {data.byClass.map((row) => (
                  <TableRow key={row.classId}>
                    <TableCell className="font-medium">{row.name}</TableCell>
                    <Counts counts={row} scale={data.scale} />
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
