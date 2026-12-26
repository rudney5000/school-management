import { useMemo, useState } from 'react';
import { PieChart, Download } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from '@shared/lib';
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
import { useAppSelector } from '@shared/store/hooks';
import { selectRole } from '@features/auth/model/selectors';
import { AttendanceSection } from './ui/AttendanceSection';
import { FeesSection } from './ui/FeesSection';
import { FeesStatistics } from './ui/FeesStatistics';
import { ResultsSection } from './ui/ResultsSection';
import { ResultsSummaryCard } from './ui/ResultsSummaryCard';
import { TeachersSection } from './ui/TeachersSection';
import {
  recentSchoolYears,
  useDownloadEnrollmentSheet,
  useEnrollmentStatistics,
  type GenderCount,
} from '@entities/statistics';

const cell = 'text-right tabular-nums';

function Counts({ row }: { row: GenderCount }) {
  return (
    <>
      <TableCell className={cell}>{row.male}</TableCell>
      <TableCell className={cell}>{row.female}</TableCell>
      <TableCell className={`${cell} font-semibold`}>{row.total}</TableCell>
    </>
  );
}

function SchoolStatistics() {
  const { t, locale } = useTranslation();
  const years = useMemo(() => recentSchoolYears(new Date()), []);
  const [year, setYear] = useState(years[0]!);

  const { data, isLoading, isError } = useEnrollmentStatistics(year);
  const download = useDownloadEnrollmentSheet();

  const exportSheet = () =>
    download.mutate({ year, locale }, { onError: () => toast.error(t('statistics.exportFailed')) });

  return (
    <div className="min-h-screen bg-secondary/40">
      <header className="sticky top-0 z-20 border-b bg-background">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6">
          <PieChart className="size-5 text-muted-foreground" aria-hidden />
          <h1 className="flex-1 text-lg font-bold tracking-tight sm:text-xl">
            {t('statistics.title')}
          </h1>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <p className="text-sm text-muted-foreground">{t('statistics.subtitle')}</p>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Select value={year} onValueChange={setYear}>
            <SelectTrigger
              className="w-full bg-background sm:w-56"
              aria-label={t('statistics.schoolYear')}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {years.map((value) => (
                <SelectItem key={value} value={value}>
                  {value}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            onClick={exportSheet}
            disabled={!data || download.isPending}
            className="sm:ml-auto"
          >
            {download.isPending ? <Spinner /> : <Download className="size-4" aria-hidden />}
            {t('statistics.export')}
          </Button>
        </div>

        {isLoading ? (
          <div className="py-16 text-center">
            <Spinner />
          </div>
        ) : isError || !data ? (
          <p className="py-10 text-center text-sm text-destructive">{t('statistics.loadFailed')}</p>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              {(['total', 'male', 'female'] as const).map((key) => (
                <div key={key} className="rounded-xl border bg-card p-4">
                  <p className="text-sm text-muted-foreground">{t(`statistics.summary.${key}`)}</p>
                  <p className="mt-1 text-2xl font-bold tabular-nums">{data.totals[key]}</p>
                </div>
              ))}
            </div>

            <section className="rounded-xl border bg-card">
              <h2 className="p-4 font-semibold sm:p-5">{t('statistics.byLevel')}</h2>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('statistics.level')}</TableHead>
                    <TableHead className="text-right">{t('statistics.classCount')}</TableHead>
                    <TableHead className="text-right">{t('statistics.male')}</TableHead>
                    <TableHead className="text-right">{t('statistics.female')}</TableHead>
                    <TableHead className="text-right">{t('statistics.total')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.byLevel.map((row) => (
                    <TableRow key={row.gradeLevel ?? 'none'}>
                      <TableCell>{row.gradeLevel ?? t('statistics.noLevel')}</TableCell>
                      <TableCell className={cell}>{row.classes}</TableCell>
                      <Counts row={row} />
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </section>

            <section className="rounded-xl border bg-card">
              <h2 className="p-4 font-semibold sm:p-5">{t('statistics.byClass')}</h2>
              {data.byClass.length === 0 ? (
                <p className="px-5 pb-6 text-sm text-muted-foreground">{t('statistics.noClass')}</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('statistics.class')}</TableHead>
                      <TableHead className="text-right">{t('statistics.male')}</TableHead>
                      <TableHead className="text-right">{t('statistics.female')}</TableHead>
                      <TableHead className="text-right">{t('statistics.total')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.byClass.map((row) => (
                      <TableRow key={row.classId}>
                        <TableCell className="font-medium">{row.name}</TableCell>
                        <Counts row={row} />
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </section>
          </>
        )}

        <ResultsSection year={year} />

        <ResultsSummaryCard />

        <AttendanceSection year={year} />

        <FeesSection year={year} />

        <TeachersSection year={year} />
      </main>
    </div>
  );
}

/** The treasurer reads the figures of the fees; the rest of the statistics is the direction's. */
export default function StatisticsPage() {
  const role = useAppSelector(selectRole);
  return role === 'treasurer' ? <FeesStatistics /> : <SchoolStatistics />;
}
