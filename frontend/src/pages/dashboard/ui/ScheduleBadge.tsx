import { CheckCircle2, Radio } from 'lucide-react';
import { useTranslation } from '@shared/lib';

type ScheduleBadgeProps = {
  status: string;
};

export function ScheduleBadge({ status }: ScheduleBadgeProps) {
  const { t } = useTranslation();

  if (status === 'live')
    return (
      <span className="flex items-center gap-1 text-xs font-semibold text-green-600 bg-green-50 px-2 py-0.5 rounded-full">
        <Radio className="h-3 w-3 animate-pulse" />{' '}
        {t('dashboard.widgets.scheduleWidget.status.live')}
      </span>
    );
  if (status === 'done')
    return (
      <span className="flex items-center gap-1 text-xs text-zinc-400 bg-zinc-100 px-2 py-0.5 rounded-full">
        <CheckCircle2 className="h-3 w-3" /> {t('dashboard.widgets.scheduleWidget.status.done')}
      </span>
    );
  if (status === 'next')
    return (
      <span className="text-xs font-medium text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-full">
        {t('dashboard.widgets.scheduleWidget.status.next')}
      </span>
    );
  return (
    <span className="text-xs text-zinc-400 bg-zinc-100 px-2 py-0.5 rounded-full">
      {t('dashboard.widgets.scheduleWidget.status.upcoming')}
    </span>
  );
}
