import { useMemo, useState } from 'react';
import { Download, Network } from 'lucide-react';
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
import { formatMoney } from '@entities/fee';
import {
  useDownloadGroupSheet,
  useGroupOverview,
  type GroupCampus,
  type GroupFees,
} from '@entities/group';
import { recentSchoolYears } from '@entities/statistics';

const cell = 'text-right tabular-nums';

const rate = (value: number | null) => (value === null ? '–' : `${value} %`);

function Figure({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
      {detail && <p className="mt-0.5 text-xs text-muted-foreground">{detail}</p>}
    </div>
  );
}

/** What was received out of what is due, in the currency of the line. */
function FeesLine({ fees }: { fees: GroupFees }) {
  const { locale } = useTranslation();
  const money = (amount: number) => formatMoney(amount, fees.currency, locale);
  return (
    <span className="tabular-nums">
      {money(fees.received)} / {money(fees.due)}
    </span>
  );
}

function CampusCard({ campus }: { campus: GroupCampus }) {
  const { t } = useTranslation();
  const facts: [string, string][] = [
    [t('group.columns.students'), String(campus.students)],
    [t('group.columns.classes'), String(campus.classes)],
    [t('group.columns.teachers'), String(campus.teachers)],
    [t('group.columns.presence'), rate(campus.presenceRate)],
    [t('group.columns.results'), rate(campus.averagePercent)],
    [t('group.columns.collection'), rate(campus.fees.collectionRate)],
  ];
  return (
    <li className="space-y-3 p-4">
      <div>
        <p className="font-semibold">{campus.name}</p>
        <p className="text-xs text-muted-foreground">{campus.code}</p>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        {facts.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-2">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-medium tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {[campus.fees, ...campus.otherFees]
        .filter((line) => line.due > 0)
        .map((line) => (
          <p key={line.currency} className="text-sm text-muted-foreground">
            {t('group.columns.fees')} : <FeesLine fees={line} />
          </p>
        ))}
    </li>
  );
}

/** The campuses of the group side by side, for the administrator of the group. */
export default function GroupPage() {
  const { t, locale } = useTranslation();
  const years = useMemo(() => recentSchoolYears(new Date()), []);
  const [year, setYear] = useState(years[0]!);
  const { data, isLoading, isError } = useGroupOverview(year);
  const download = useDownloadGroupSheet();
  const exportSheet = () =>
    download.mutate({ year, locale }, { onError: () => toast.error(t('group.exportFailed')) });

  return (
    <div className="min-h-screen bg-secondary/40">
      <header className="sticky top-0 z-20 border-b bg-background">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6">
          <Network className="size-5 text-muted-foreground" aria-hidden />
          <h1 className="flex-1 text-lg font-bold tracking-tight sm:text-xl">{t('group.title')}</h1>
          <Button
            variant="outline"
            onClick={exportSheet}
            disabled={!data || data.campuses.length === 0 || download.isPending}
          >
            {download.isPending ? <Spinner /> : <Download className="size-4" aria-hidden />}
            {t('group.export')}
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <p className="text-sm text-muted-foreground">
          {data ? t('group.subtitleOf', { name: data.school.name }) : t('group.subtitle')}
        </p>

        <Select value={year} onValueChange={setYear}>
          <SelectTrigger
            className="w-full bg-background sm:w-56"
            aria-label={t('group.schoolYear')}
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

        {isLoading ? (
          <div className="py-16 text-center">
            <Spinner />
          </div>
        ) : isError || !data ? (
          <p className="py-10 text-center text-sm text-destructive">{t('group.loadFailed')}</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Figure label={t('group.totals.campuses')} value={String(data.totals.campuses)} />
              <Figure
                label={t('group.totals.students')}
                value={String(data.totals.students)}
                detail={t('group.totals.classesDetail', { count: data.totals.classes })}
              />
              <Figure label={t('group.totals.teachers')} value={String(data.totals.teachers)} />
              <Figure
                label={t('group.totals.presence')}
                value={rate(data.totals.presenceRate)}
                detail={
                  data.totals.averagePercent === null
                    ? undefined
                    : t('group.totals.resultsDetail', { value: data.totals.averagePercent })
                }
              />
            </div>

            {data.totals.fees.some((line) => line.due > 0) && (
              <section className="rounded-xl border bg-card p-4">
                <h2 className="text-sm font-semibold">{t('group.totals.fees')}</h2>
                <ul className="mt-2 space-y-1 text-sm">
                  {data.totals.fees
                    .filter((line) => line.due > 0)
                    .map((line) => (
                      <li key={line.currency} className="flex flex-wrap justify-between gap-2">
                        <FeesLine fees={line} />
                        <span className="text-muted-foreground">
                          {t('group.totals.collected', { value: rate(line.collectionRate) })}
                        </span>
                      </li>
                    ))}
                </ul>
              </section>
            )}

            <section className="overflow-hidden rounded-xl border bg-card">
              {data.campuses.length === 0 ? (
                <p className="p-6 text-sm text-muted-foreground">{t('group.empty')}</p>
              ) : (
                <>
                  <ul className="divide-y sm:hidden">
                    {data.campuses.map((campus) => (
                      <CampusCard key={campus.id} campus={campus} />
                    ))}
                  </ul>
                  <Table className="hidden sm:table">
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t('group.columns.campus')}</TableHead>
                        <TableHead className={cell}>{t('group.columns.students')}</TableHead>
                        <TableHead className={cell}>{t('group.columns.classes')}</TableHead>
                        <TableHead className={cell}>{t('group.columns.teachers')}</TableHead>
                        <TableHead className={cell}>{t('group.columns.presence')}</TableHead>
                        <TableHead className={cell}>{t('group.columns.results')}</TableHead>
                        <TableHead className={cell}>{t('group.columns.fees')}</TableHead>
                        <TableHead className={cell}>{t('group.columns.collection')}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.campuses.map((campus) => (
                        <TableRow key={campus.id}>
                          <TableCell>
                            <p className="font-medium">{campus.name}</p>
                            <p className="text-xs text-muted-foreground">{campus.code}</p>
                          </TableCell>
                          <TableCell className={cell}>{campus.students}</TableCell>
                          <TableCell className={cell}>{campus.classes}</TableCell>
                          <TableCell className={cell}>{campus.teachers}</TableCell>
                          <TableCell className={cell}>{rate(campus.presenceRate)}</TableCell>
                          <TableCell className={cell}>{rate(campus.averagePercent)}</TableCell>
                          <TableCell className={cell}>
                            {[campus.fees, ...campus.otherFees].some((line) => line.due > 0)
                              ? [campus.fees, ...campus.otherFees]
                                  .filter((line) => line.due > 0)
                                  .map((line) => (
                                    <div key={line.currency}>
                                      <FeesLine fees={line} />
                                    </div>
                                  ))
                              : '–'}
                          </TableCell>
                          <TableCell className={cell}>{rate(campus.fees.collectionRate)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
