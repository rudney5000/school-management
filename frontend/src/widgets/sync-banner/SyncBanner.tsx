import {
  AlertTriangle,
  CheckCircle2,
  CloudOff,
  RefreshCw,
  ServerOff,
  ShieldOff,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useTranslation } from '@shared/lib';
import { chosenSchoolServer } from '@shared/config/server';
import { ServerUnreachable, useSyncStatus } from '@entities/sync-status';
import { bannerFor, type BannerIcon, type Tone } from './banner-state';

const TONES: Record<Tone, string> = {
  quiet: 'bg-zinc-50 text-zinc-500 border-zinc-100',
  info: 'bg-blue-50 text-blue-700 border-blue-100',
  warning: 'bg-amber-50 text-amber-800 border-amber-200',
  danger: 'bg-red-50 text-red-700 border-red-200',
};

const ICONS: Record<BannerIcon, LucideIcon> = {
  serverOff: ServerOff,
  cloudOff: CloudOff,
  alert: AlertTriangle,
  shieldOff: ShieldOff,
  sending: RefreshCw,
  ok: CheckCircle2,
};

/** "2 minutes ago", in the app's language. */
function since(iso: string, locale: string): string {
  const seconds = Math.round((new Date(iso).getTime() - Date.now()) / 1000);
  const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  if (Math.abs(seconds) < 60) return format.format(seconds, 'second');
  const minutes = Math.round(seconds / 60);
  if (Math.abs(minutes) < 60) return format.format(minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return format.format(hours, 'hour');
  return format.format(Math.round(hours / 24), 'day');
}

/**
 * Where a workstation on a school's server stands (ADR-010 D6): the school's
 * server out of reach (nothing works), or the cloud out of reach (the school
 * keeps working, its changes wait). Shown only on a school's server.
 */
export function SyncBanner() {
  const { t, locale } = useTranslation();
  const schoolServer = chosenSchoolServer();
  const { data, error } = useSyncStatus(!!schoolServer);

  const banner = bannerFor({
    schoolServer,
    status: data,
    serverUnreachable: error instanceof ServerUnreachable,
    lastSuccessText: data?.enabled && data.lastSuccessAt ? since(data.lastSuccessAt, locale) : null,
  });
  if (!banner) return null;

  const Icon = ICONS[banner.icon];
  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex items-start gap-2 border-b px-4 py-2 text-xs sm:text-sm ${TONES[banner.tone]}`}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div className="min-w-0">
        <p>{t(`syncBanner.${banner.message}`, banner.values)}</p>
        {banner.detail && <p className="mt-0.5 break-words opacity-80">{banner.detail}</p>}
      </div>
    </div>
  );
}
