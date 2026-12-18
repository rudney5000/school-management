import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui';
import { AttendanceOverviewChart } from './AttendanceOverviewChart';
import {
  eachMonthOfInterval,
  endOfMonth,
  format,
  startOfMonth,
  startOfYear,
  subMonths,
} from 'date-fns';
import { attendanceRate, useAttendanceSummary } from '@entities/attendances';
import { useTranslation } from '@shared/lib';
import { useDateLocale } from '@shared/lib/date';

interface AttendanceOverviewProps {
  overviewPeriod: string;
  onOverviewPeriodChange: (value: string) => void;
  subSchoolId: string;
  accent: string;
}

export function AttendanceOverview({
  overviewPeriod,
  onOverviewPeriodChange,
  subSchoolId,
  accent,
}: AttendanceOverviewProps) {
  const { t } = useTranslation();
  const locale = useDateLocale();
  const now = new Date();
  const start = overviewPeriod === 'This Year' ? startOfYear(now) : startOfMonth(subMonths(now, 5));
  const { data } = useAttendanceSummary({
    subSchoolId,
    from: format(start, 'yyyy-MM-dd'),
    to: format(endOfMonth(now), 'yyyy-MM-dd'),
  });

  // A month without any record is a gap in the curve, not a month at 0%.
  const chartData = eachMonthOfInterval({ start, end: now }).map((date) => {
    const found = data?.months.find((m) => m.month === format(date, 'yyyy-MM'));
    const rate = found && {
      students: attendanceRate(found.students),
      teachers: attendanceRate(found.teachers),
    };
    return {
      month: format(date, 'MMM', { locale }),
      students: rate?.students == null ? null : Math.round(rate.students),
      teachers: rate?.teachers == null ? null : Math.round(rate.teachers),
    };
  });

  return (
    <div
      className="w-full lg:w-[340px] shrink-0 rounded-xl border border-border bg-card p-4 shadow-sm"
      style={{ boxShadow: `0 4px 24px 0 color-mix(in srgb, ${accent} 9.4%, transparent)` }}
    >
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-semibold text-foreground">
          {t('dashboard.attendance.overview.title')}
        </h2>
        <Select value={overviewPeriod} onValueChange={onOverviewPeriodChange}>
          <SelectTrigger className="h-7 w-36 text-xs gap-1 border border-border rounded-lg">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="Last Semester">
              {t('dashboard.attendance.overview.periods.lastSemester')}
            </SelectItem>
            <SelectItem value="This Year">
              {t('dashboard.attendance.overview.periods.thisYear')}
            </SelectItem>
          </SelectContent>
        </Select>
      </div>
      <AttendanceOverviewChart data={chartData} />
    </div>
  );
}
