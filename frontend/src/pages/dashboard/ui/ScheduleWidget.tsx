import { useEffect, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';

import { Button, Card, CardContent, CardHeader, CardTitle } from '@/shared/ui/';
import { Plus } from 'lucide-react';
import { cn } from '@/shared/lib/utils';
import { ScheduleBadge } from './ScheduleBadge';
import { scheduleApi } from '@/entities/schedule/api/schedule.api';
import { Status } from '@shared/helperClass/CommonResponse';
import type { Schedule } from '@entities/schedule';
import { useCurrentSubSchoolId } from '@entities/sub-school/lib/useCurrentSubSchoolId';
import { useTranslation } from '@shared/lib';
import { useAppSelector } from '@shared/store/hooks';
import { formatTimeOfDay } from '../lib/dateLocale';

// The roles the server lets create an event.
const EVENT_MANAGERS = ['admin', 'director', 'super_admin', 'secretary'];

type ScheduleStatus = 'live' | 'upcoming' | 'done' | 'next';

interface ScheduleItem {
  id: string;
  startTime: string;
  course: string;
  room: string;
  status: ScheduleStatus;
}

const DAY_INDEX_TO_ENUM: Schedule['dayOfWeek'][] = [
  'SUNDAY',
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
];

function timeStringToMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map((v) => parseInt(v, 10));
  return hours * 60 + minutes;
}

export function ScheduleWidget() {
  const { t, locale } = useTranslation();
  const subSchoolId = useCurrentSubSchoolId();
  const navigate = useNavigate();
  const role = useAppSelector((s) => s.auth.role);
  const canCreateEvent = EVENT_MANAGERS.includes(role ?? '');
  const [schedule, setSchedule] = useState<ScheduleItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!subSchoolId) return;

    const fetchSchedule = async () => {
      try {
        // A parent sees the day of their children's classes, not of the whole school.
        const scheduleResponse =
          role === 'parent'
            ? await scheduleApi.getMyChildrenSchedules(subSchoolId)
            : await scheduleApi.getAll({ subSchoolId });

        if (scheduleResponse.status !== Status.Success || !Array.isArray(scheduleResponse.result)) {
          setLoading(false);
          return;
        }

        const today = new Date();
        const todayDayEnum = DAY_INDEX_TO_ENUM[today.getDay()];
        const nowMinutes = today.getHours() * 60 + today.getMinutes();

        const todaySchedules = scheduleResponse.result
          .filter((s) => s.dayOfWeek === todayDayEnum)
          .sort((a, b) => timeStringToMinutes(a.startTime) - timeStringToMinutes(b.startTime));

        const nextIndex = todaySchedules.findIndex(
          (s) => timeStringToMinutes(s.startTime) > nowMinutes,
        );

        const items: ScheduleItem[] = todaySchedules.map((s, index) => {
          const startMinutes = timeStringToMinutes(s.startTime);
          const endMinutes = timeStringToMinutes(s.endTime);

          let status: ScheduleStatus = 'upcoming';
          if (nowMinutes >= startMinutes && nowMinutes <= endMinutes) {
            status = 'live';
          } else if (nowMinutes > endMinutes) {
            status = 'done';
          } else if (index === nextIndex) {
            status = 'next';
          }

          return {
            id: s.id,
            startTime: s.startTime,
            course: `${s.course.name} — ${s.class.name}`,
            room: s.room ?? t('dashboard.widgets.scheduleWidget.noRoomAssigned'),
            status,
          };
        });

        setSchedule(items);
      } catch (error) {
        console.error('Error fetching schedule:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchSchedule();
  }, [subSchoolId, role]);

  if (loading) {
    return (
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base">
                {t('dashboard.widgets.scheduleWidget.title')}
              </CardTitle>
              <p className="text-xs text-zinc-400 mt-0.5">
                {t('dashboard.widgets.scheduleWidget.loading')}
              </p>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-12 bg-zinc-100 rounded-lg animate-pulse" />
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="text-base">
              {t('dashboard.widgets.scheduleWidget.title')}
            </CardTitle>

            <p className="text-xs text-zinc-400 mt-0.5">
              {new Date().toLocaleDateString(locale, {
                weekday: 'long',
                month: 'short',
                day: 'numeric',
              })}{' '}
              · {t('dashboard.widgets.scheduleWidget.periods', { count: schedule.length })}
            </p>
          </div>

          {canCreateEvent && (
            <Button
              size="sm"
              className="bg-brand hover:bg-brand-hover text-brand-foreground text-xs h-8 gap-1 shrink-0"
              onClick={() =>
                navigate({
                  to: '/$locale/sub-schools/$subSchoolId/events',
                  params: { locale, subSchoolId: subSchoolId ?? '' },
                })
              }
            >
              <Plus className="h-3 w-3" />
              {t('dashboard.widgets.scheduleWidget.newEvent')}
            </Button>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-1">
        {schedule.length === 0 ? (
          <div className="text-center text-sm text-zinc-400 py-8">
            {t('dashboard.widgets.scheduleWidget.noSchedule')}
          </div>
        ) : (
          schedule.map((item) => (
            <div
              key={item.id}
              className={cn(
                'flex items-center gap-2 sm:gap-3 px-3 py-2.5 rounded-lg',
                item.status === 'live' ? 'bg-brand/10 ring-1 ring-brand/25' : 'hover:bg-zinc-50',
              )}
            >
              <div className="w-[4.5rem] text-xs font-mono text-zinc-400 shrink-0">
                {formatTimeOfDay(item.startTime, locale)}
              </div>

              <div className="flex-1 min-w-0">
                <div
                  className={cn(
                    'text-xs sm:text-sm font-semibold truncate',
                    item.status === 'live' ? 'text-brand-ink' : 'text-zinc-800',
                  )}
                >
                  {item.course}
                </div>

                <div className="text-xs text-zinc-400 truncate">{item.room}</div>
              </div>

              <ScheduleBadge status={item.status} />
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}
