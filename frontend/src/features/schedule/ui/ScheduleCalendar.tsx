import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn, useTranslation } from '@shared/lib';
import { Button } from '@shared/ui';
import type { Schedule } from '@entities/schedule';
import { DAY_ORDER, mondayFirstIndex, weekdayLabels } from '../lib/weekdays';

type ScheduleCalendarProps<T extends Schedule = Schedule> = {
  currentDate: Date;
  onMonthChange: (date: Date) => void;
  onTodayClick: () => void;
  schedules: T[];
  onScheduleClick?: (schedule: T) => void;
};

const DAY_BG_COLORS = [
  'bg-[#E8F5F0] dark:bg-[#12332b]',
  'bg-[#EDE9FF] dark:bg-[#2a2150]',
  'bg-[#FFF8E6] dark:bg-[#3a2f12]',
  'bg-[#FFE9EC] dark:bg-[#3d1a22]',
];

const DAY_TEXT_COLORS = ['text-emerald-600', 'text-purple-600', 'text-amber-600', 'text-rose-600'];

export const ScheduleCalendar = <T extends Schedule>({
  currentDate,
  onMonthChange,
  onTodayClick,
  schedules,
  onScheduleClick,
}: ScheduleCalendarProps<T>) => {
  const { t, locale } = useTranslation();

  const getDaysInMonth = (date: Date) => {
    const year = date.getFullYear();
    const month = date.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const startDay = mondayFirstIndex(firstDay);
    const totalDays = lastDay.getDate();

    const days = [];
    for (let i = 0; i < startDay; i++) {
      days.push(null);
    }
    for (let i = 1; i <= totalDays; i++) {
      days.push(new Date(year, month, i));
    }
    return days;
  };

  const getSchedulesForDay = (day: Date) => {
    const dayOfWeek = DAY_ORDER[day.getDay()];
    return schedules.filter((s) => s.dayOfWeek === dayOfWeek);
  };

  const getDayColorIndex = (dayOfWeek: string) => {
    return DAY_ORDER.indexOf(dayOfWeek as Schedule['dayOfWeek']) % DAY_BG_COLORS.length;
  };

  const isToday = (day: Date) => {
    const today = new Date();
    return (
      day.getDate() === today.getDate() &&
      day.getMonth() === today.getMonth() &&
      day.getFullYear() === today.getFullYear()
    );
  };

  const days = getDaysInMonth(currentDate);
  const monthName = currentDate.toLocaleDateString(locale, {
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="mb-4 sm:mb-6">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button variant="outline" size="sm" onClick={onTodayClick} className="rounded-xl">
            {t('dashboard.schedules.calendar.today')}
          </Button>
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => {
                const newDate = new Date(currentDate);
                newDate.setMonth(newDate.getMonth() - 1);
                onMonthChange(newDate);
              }}
              className="h-8 w-8 rounded-lg"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="min-w-36 text-center text-base font-semibold text-zinc-900 sm:text-lg">
              {monthName.charAt(0).toUpperCase() + monthName.slice(1)}
            </span>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => {
                const newDate = new Date(currentDate);
                newDate.setMonth(newDate.getMonth() + 1);
                onMonthChange(newDate);
              }}
              className="h-8 w-8 rounded-lg"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>

      <div className="flex-1 min-h-0 bg-card rounded-2xl border border-zinc-200 p-2 sm:p-4 overflow-y-auto">
        <div className="grid grid-cols-7 gap-1 sm:gap-2 mb-2">
          {weekdayLabels(locale).map((day) => (
            <div
              key={day}
              className="truncate text-center text-[10px] font-semibold uppercase tracking-wide text-zinc-400 py-2 sm:text-xs sm:tracking-wider"
            >
              {day}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1 sm:gap-2">
          {days.map((day, index) => {
            if (!day) {
              return <div key={`empty-${index}`} className="aspect-square" />;
            }

            const daySchedules = getSchedulesForDay(day);
            const isCurrentDay = isToday(day);
            const dayOfWeek = DAY_ORDER[day.getDay()];
            const colorIndex = getDayColorIndex(dayOfWeek);
            const hasSchedules = daySchedules.length > 0;

            return (
              <div
                key={day.toISOString()}
                onClick={() => daySchedules[0] && onScheduleClick?.(daySchedules[0])}
                className={cn(
                  'aspect-square rounded-lg border-2 p-1 sm:rounded-xl sm:p-2 flex flex-col gap-1 transition-all hover:border-zinc-300',
                  onScheduleClick && hasSchedules && 'cursor-pointer',
                  isCurrentDay
                    ? 'border-brand bg-brand text-brand-foreground'
                    : hasSchedules
                      ? cn('border-transparent', DAY_BG_COLORS[colorIndex])
                      : 'border-zinc-100 bg-zinc-50',
                )}
              >
                <span
                  className={cn(
                    'text-sm font-semibold',
                    isCurrentDay ? 'text-white' : 'text-zinc-700',
                  )}
                >
                  {day.getDate()}
                </span>
                {hasSchedules && (
                  <span
                    className={cn(
                      'text-xs font-medium mt-auto',
                      isCurrentDay ? 'text-white/80' : DAY_TEXT_COLORS[colorIndex],
                    )}
                    title={t('dashboard.schedules.task', { count: daySchedules.length })}
                  >
                    <span className="sm:hidden">{daySchedules.length}</span>
                    <span className="hidden sm:inline">
                      {t('dashboard.schedules.task', { count: daySchedules.length })}
                    </span>
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
