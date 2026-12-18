import React from 'react';
import { Star, Clock, MapPin, Pencil, Trash2, Radio, Copy, ExternalLink } from 'lucide-react';
import { cn, useTranslation, getInitials } from '@shared/lib';
import { Avatar, AvatarFallback, Button } from '@shared/ui';
import type { ScheduleWithRelations } from '@entities/schedule';
import { DAY_ORDER, weekdayLabel } from '../lib/weekdays';

type ScheduleListProps = {
  schedules: ScheduleWithRelations[];
  onEdit?: (schedule: ScheduleWithRelations) => void;
  onDelete?: (schedule: ScheduleWithRelations) => void;
};

const COURSE_COLORS = [
  'bg-[#E8F5F0] text-emerald-700 dark:bg-[#12332b]',
  'bg-[#EDE9FF] text-purple-700 dark:bg-[#2a2150]',
  'bg-[#FFF8E6] text-amber-700 dark:bg-[#3a2f12]',
  'bg-[#FFE9EC] text-rose-700 dark:bg-[#3d1a22]',
];

const getCourseColor = (courseId: string) => {
  const index =
    courseId.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0) % COURSE_COLORS.length;
  return COURSE_COLORS[index];
};

/** 08:00:00 -> 08:00 */
const hhmm = (time: string) => time.slice(0, 5);

export const ScheduleList: React.FC<ScheduleListProps> = ({ schedules, onEdit, onDelete }) => {
  const { t, locale } = useTranslation();

  const sortedSchedules = React.useMemo(() => {
    return [...schedules].sort((a, b) => {
      // The week starts on Monday.
      const dayOrderA = (DAY_ORDER.indexOf(a.dayOfWeek) + 6) % 7;
      const dayOrderB = (DAY_ORDER.indexOf(b.dayOfWeek) + 6) % 7;
      if (dayOrderA !== dayOrderB) return dayOrderA - dayOrderB;
      return a.startTime.localeCompare(b.startTime);
    });
  }, [schedules]);

  return (
    <div className="flex flex-col h-full">
      <h2 className="text-lg font-semibold text-zinc-900 mb-4">
        {t('dashboard.schedules.list.title')}
      </h2>
      <p className="text-xs text-zinc-400 mb-4">
        {new Date().toLocaleDateString(locale, { month: 'long', year: 'numeric' })}
      </p>

      <div className="flex-1 space-y-3 lg:overflow-y-auto lg:pr-2">
        {sortedSchedules.length === 0 ? (
          <div className="text-center py-8 text-zinc-400">
            {t('dashboard.schedules.list.empty')}
          </div>
        ) : (
          sortedSchedules.map((schedule) => {
            const courseColor = getCourseColor(schedule.courseId);
            const teacherName = `${schedule.teacher.firstName} ${schedule.teacher.lastName}`;

            return (
              <div
                key={schedule.id}
                className={cn(
                  'bg-card rounded-2xl border border-zinc-200 p-4 shadow-sm hover:shadow-md transition-shadow',
                )}
              >
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <div
                      className={cn(
                        'w-9 h-9 rounded-lg flex items-center justify-center shrink-0',
                        courseColor,
                      )}
                    >
                      <Star className="h-4 w-4 fill-current" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-zinc-900 break-words">
                        {schedule.course.name}
                      </h3>
                      <p className="text-xs text-zinc-500 break-words">{schedule.class.name}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    {onEdit && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-zinc-400 hover:text-zinc-700"
                        onClick={() => onEdit(schedule)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                    )}
                    {onDelete && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-zinc-400 hover:text-rose-600"
                        onClick={() => onDelete(schedule)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mb-3">
                  <div className="flex items-center gap-1.5 text-xs text-zinc-600">
                    <Clock className="h-3.5 w-3.5" />
                    <span>
                      {hhmm(schedule.startTime)} - {hhmm(schedule.endTime)}
                    </span>
                  </div>
                  {schedule.room && (
                    <div className="flex items-center gap-1.5 text-xs text-zinc-600">
                      <MapPin className="h-3.5 w-3.5" />
                      <span>{schedule.room}</span>
                    </div>
                  )}
                </div>

                {schedule.isLiveSession && schedule.liveUrl && (
                  <div className="flex items-center gap-2 pt-2 border-t mb-3">
                    <Radio className="w-3.5 h-3.5 text-red-500" />
                    <span className="text-xs font-medium text-red-600">
                      {t('dashboard.courses.live.available')}
                    </span>
                    <div className="ml-auto flex gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6"
                        onClick={() => window.open(schedule.liveUrl!, '_blank')}
                        title={t('dashboard.courses.actions.openLive')}
                      >
                        <ExternalLink size={12} />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6"
                        onClick={() => navigator.clipboard.writeText(schedule.liveUrl!)}
                        title={t('dashboard.courses.actions.copyLink')}
                      >
                        <Copy size={12} />
                      </Button>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between mt-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <Avatar className="h-6 w-6 shrink-0">
                      <AvatarFallback className="bg-[#1755EC]/10 text-[#1755EC] text-[10px] font-semibold">
                        {getInitials(teacherName)}
                      </AvatarFallback>
                    </Avatar>
                    <span className="truncate text-xs text-zinc-500">{teacherName}</span>
                  </div>
                  <span className="shrink-0 text-xs font-medium text-zinc-400">
                    {weekdayLabel(schedule.dayOfWeek, locale)}
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
