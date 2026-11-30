import type { SyncStatus } from '@entities/sync-status/model/types';

export type Tone = 'quiet' | 'info' | 'warning' | 'danger';
export type BannerIcon = 'serverOff' | 'cloudOff' | 'alert' | 'shieldOff' | 'sending' | 'ok';

export type Banner = {
  tone: Tone;
  icon: BannerIcon;
  /** Translation key under `syncBanner.`, with its values. */
  message: string;
  values: Record<string, string | number>;
  detail: string | null;
};

/**
 * What the banner says (ADR-010 D6), from the sync status or the failure to
 * read it. Null: nothing to show (not a school's server, or not set up yet).
 */
export function bannerFor(input: {
  schoolServer: string | null;
  status: SyncStatus | undefined;
  serverUnreachable: boolean;
  lastSuccessText: string | null;
}): Banner | null {
  const { schoolServer, status, serverUnreachable, lastSuccessText } = input;
  if (!schoolServer) return null;

  // The school's server itself is out of reach: nothing works from here.
  if (serverUnreachable) {
    return {
      tone: 'danger',
      icon: 'serverOff',
      message: 'serverUnreachable',
      values: { address: schoolServer },
      detail: null,
    };
  }
  if (!status?.enabled) return null;

  const count = { count: status.pending };
  switch (status.state) {
    case 'offline':
      // Only the cloud is out of reach: the school keeps working.
      return { tone: 'warning', icon: 'cloudOff', message: 'offline', values: count, detail: null };
    case 'blocked':
      return {
        tone: 'danger',
        icon: 'alert',
        // Nothing waiting to leave: it is the cloud's changes that could not be
        // applied here, the school's own went through.
        message: status.pending > 0 ? 'blocked' : 'receiveBlocked',
        values: count,
        detail: status.lastError,
      };
    case 'revoked':
      return { tone: 'danger', icon: 'shieldOff', message: 'revoked', values: {}, detail: null };
    default:
      if (status.state === 'sending' || status.pending > 0) {
        return { tone: 'info', icon: 'sending', message: 'sending', values: count, detail: null };
      }
      return lastSuccessText
        ? {
            tone: 'quiet',
            icon: 'ok',
            message: 'synced',
            values: { when: lastSuccessText },
            detail: null,
          }
        : { tone: 'quiet', icon: 'ok', message: 'upToDate', values: {}, detail: null };
  }
}
