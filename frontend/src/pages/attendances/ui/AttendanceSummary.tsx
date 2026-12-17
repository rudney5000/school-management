import { endOfMonth, endOfWeek, format, startOfMonth, startOfWeek } from 'date-fns';
import { Zap, TrendingUp } from 'lucide-react';
import {
  Badge,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Separator,
} from '@/shared/ui';
import {
  type AttendanceCounts,
  attendanceRate,
  recordedCount,
  useAttendanceSummary,
} from '@entities/attendances';
import { useTranslation } from '@shared/lib';

interface AttendanceSummaryProps {
  subSchoolId: string;
  summaryPeriod: string;
  onSummaryPeriodChange: (value: string) => void;
}

function rangeOf(period: string) {
  const now = new Date();
  const [from, to] =
    period === 'This Week'
      ? [startOfWeek(now, { weekStartsOn: 1 }), endOfWeek(now, { weekStartsOn: 1 })]
      : period === 'This Month'
        ? [startOfMonth(now), endOfMonth(now)]
        : [now, now];
  return { from: format(from, 'yyyy-MM-dd'), to: format(to, 'yyyy-MM-dd') };
}

function SummaryCard({
  title,
  counts,
  background,
}: {
  title: string;
  counts: AttendanceCounts | undefined;
  background: string;
}) {
  const { t } = useTranslation();
  const total = counts ? recordedCount(counts) : 0;
  const rate = counts ? attendanceRate(counts) : null;
  const share = (value: number) => (total > 0 ? `${((value / total) * 100).toFixed(1)}%` : '—');

  return (
    <div className="rounded-xl p-4 text-white" style={{ background }}>
      <div className="flex items-start justify-between mb-1">
        <p className="text-sm font-semibold opacity-90">{title}</p>
        <Zap className="size-8 opacity-20" />
      </div>
      <div className="flex items-center gap-2 mb-1">
        <span className="text-2xl font-bold">
          {counts && total > 0 ? counts.present + counts.late : '—'}
        </span>
        {rate !== null && (
          <Badge className="text-[10px] px-1.5 py-0 h-5 bg-white/20 text-white border-0 font-medium">
            <TrendingUp className="size-3 mr-0.5" />
            {rate.toFixed(1)}%
          </Badge>
        )}
      </div>
      <p className="text-xs opacity-75">
        {total > 0
          ? t('dashboard.attendance.summary.stats.totalPresent')
          : t('dashboard.attendance.summary.noRecords')}
      </p>
      <Separator className="my-3 bg-white/20" />
      <div className="grid grid-cols-3 gap-1 text-center">
        {(
          [
            ['onTime', counts?.present],
            ['late', counts?.late],
            ['absent', counts?.absent],
          ] as const
        ).map(([key, value]) => (
          <div key={key}>
            <p className="font-semibold text-sm">{total > 0 ? value : '—'}</p>
            <p className="text-[10px] opacity-70">
              {t(`dashboard.attendance.summary.stats.${key}`)}
            </p>
            <p className="text-[10px] opacity-70">{share(value ?? 0)}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AttendanceSummary({
  subSchoolId,
  summaryPeriod,
  onSummaryPeriodChange,
}: AttendanceSummaryProps) {
  const { t } = useTranslation();
  const { data } = useAttendanceSummary({ subSchoolId, ...rangeOf(summaryPeriod) });

  return (
    <div className="flex-1 min-w-0">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 mb-3">
        <h2 className="text-sm font-semibold text-foreground">
          {t('dashboard.attendance.summary.title')}
        </h2>
        <Select value={summaryPeriod} onValueChange={onSummaryPeriodChange}>
          <SelectTrigger className="h-8 w-36 text-xs gap-1 border border-border rounded-lg">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="Today">{t('dashboard.attendance.summary.periods.today')}</SelectItem>
            <SelectItem value="This Week">
              {t('dashboard.attendance.summary.periods.week')}
            </SelectItem>
            <SelectItem value="This Month">
              {t('dashboard.attendance.summary.periods.month')}
            </SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <SummaryCard
          title={t('dashboard.attendance.table.tabs.students')}
          counts={data?.students}
          background="linear-gradient(135deg, #f472b6 0%, #c084fc 100%)"
        />
        <SummaryCard
          title={t('dashboard.attendance.table.tabs.teachers')}
          counts={data?.teachers}
          background="linear-gradient(135deg, #22d3ee 0%, #6366f1 100%)"
        />
      </div>
    </div>
  );
}
