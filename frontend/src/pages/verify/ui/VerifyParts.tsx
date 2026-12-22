import type { ReactNode } from 'react';
import { isSupportedLocale } from '@shared/config/i18n/locale-config';
import { cn } from '@shared/lib/utils';

const LOCALE_STORAGE_KEY = 'locale';

/**
 * The page opens from a QR code, outside of the /$locale routes: the language
 * is the one the visitor chose in the app before, else the browser's, else
 * French.
 */
export function pageLanguage(): string {
  try {
    const saved = localStorage.getItem(LOCALE_STORAGE_KEY) ?? undefined;
    if (isSupportedLocale(saved)) return saved;
  } catch {
    // Storage can be blocked; the browser language still works.
  }
  const browser = navigator.language?.slice(0, 2);
  return isSupportedLocale(browser) ? browser : 'fr';
}

export function formatDate(day: string, language: string): string {
  const date = new Date(`${day}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return day;
  return new Intl.DateTimeFormat(language, { dateStyle: 'long', timeZone: 'UTC' }).format(date);
}

export function Shell({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-screen items-start justify-center bg-muted/40 px-4 py-10 text-foreground sm:items-center">
      <div className="w-full max-w-md">{children}</div>
    </main>
  );
}

export function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 py-3 sm:flex-row sm:justify-between sm:gap-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium sm:text-right">{value}</dd>
    </div>
  );
}

export function Verdict({
  tone,
  icon,
  title,
  text,
}: {
  tone: 'valid' | 'revoked' | 'unknown';
  icon: ReactNode;
  title: string;
  text: string;
}) {
  return (
    <div
      role="status"
      className={cn(
        'flex items-start gap-3 rounded-xl p-4',
        tone === 'valid' && 'bg-emerald-50 text-emerald-900',
        tone === 'revoked' && 'bg-red-50 text-red-900',
        tone === 'unknown' && 'bg-muted text-foreground',
      )}
    >
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div className="space-y-1">
        <h1 className="text-lg font-semibold leading-tight">{title}</h1>
        <p className="text-sm opacity-90">{text}</p>
      </div>
    </div>
  );
}
