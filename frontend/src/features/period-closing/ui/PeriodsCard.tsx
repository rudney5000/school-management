import { useState } from 'react';
import { Lock, LockOpen } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from '@shared/lib';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  Spinner,
  Textarea,
} from '@/shared/ui';
import {
  useAcademicPeriods,
  useClosePeriod,
  usePeriodEvents,
  useReopenPeriod,
  type AcademicPeriod,
} from '@entities/academic-period';

const MIN_REASON = 3;

/**
 * The periods of grades of a school, closed or open (ADR-010 D5). Closed, a
 * period's grades are the base of the official report cards: they are only
 * corrected with a written reason, kept in the history.
 */
export function PeriodsCard({ subSchoolId }: { subSchoolId: string }) {
  const { t, locale } = useTranslation();
  const { data: periods = [], isLoading } = useAcademicPeriods({ subSchoolId });
  const { data: events = [] } = usePeriodEvents(subSchoolId);
  const close = useClosePeriod(subSchoolId);
  const reopen = useReopenPeriod(subSchoolId);
  const [choice, setChoice] = useState<{ period: AcademicPeriod; act: 'close' | 'reopen' } | null>(
    null,
  );
  const [reason, setReason] = useState('');

  const day = (iso: string) => new Date(iso).toLocaleDateString(locale, { dateStyle: 'medium' });
  const stop = () => {
    setChoice(null);
    setReason('');
  };

  const confirm = () => {
    if (!choice) return;
    const { period, act } = choice;
    const done = () => {
      toast.success(t(act === 'close' ? 'periodClosing.closedDone' : 'periodClosing.reopenedDone'));
      stop();
    };
    if (act === 'close') {
      close.mutate({ id: period.id, reason: reason.trim() || undefined }, { onSuccess: done });
    } else {
      reopen.mutate({ id: period.id, reason: reason.trim() }, { onSuccess: done });
    }
  };

  const needsReason = choice?.act === 'reopen';
  const ready = !needsReason || reason.trim().length >= MIN_REASON;
  const pending = close.isPending || reopen.isPending;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Lock className="size-5 text-muted-foreground" aria-hidden />
          {t('periodClosing.title')}
        </CardTitle>
        <CardDescription>{t('periodClosing.description')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading && <Spinner />}
        {!isLoading && periods.length === 0 && (
          <p className="text-sm text-muted-foreground">{t('periodClosing.none')}</p>
        )}
        <ul className="divide-y">
          {[...periods]
            .sort((a, b) => a.startDate.localeCompare(b.startDate))
            .map((period) => (
              <li key={period.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{period.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {day(period.startDate)} → {day(period.endDate)}
                  </p>
                </div>
                {period.closedAt ? (
                  <Badge variant="secondary">
                    {t('periodClosing.closed', { date: day(period.closedAt) })}
                  </Badge>
                ) : (
                  <Badge variant="outline">{t('periodClosing.open')}</Badge>
                )}
                <Button
                  size="sm"
                  variant={period.closedAt ? 'outline' : 'default'}
                  onClick={() => setChoice({ period, act: period.closedAt ? 'reopen' : 'close' })}
                >
                  {period.closedAt ? (
                    <LockOpen className="mr-1.5 size-4" aria-hidden />
                  ) : (
                    <Lock className="mr-1.5 size-4" aria-hidden />
                  )}
                  {t(period.closedAt ? 'periodClosing.reopen' : 'periodClosing.close')}
                </Button>
              </li>
            ))}
        </ul>

        <div>
          <h3 className="mb-2 text-sm font-medium">{t('periodClosing.log')}</h3>
          {events.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('periodClosing.noEvents')}</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {[...events].reverse().map((event) => (
                <li key={event.id}>
                  {t(
                    event.action === 'close' ? 'periodClosing.logClose' : 'periodClosing.logReopen',
                    {
                      actor: event.actorName ?? '—',
                      period: event.periodName,
                    },
                  )}
                  <span className="text-muted-foreground">
                    {' · '}
                    {new Date(
                      /Z|[+-]\d\d:\d\d$/.test(event.createdAt)
                        ? event.createdAt
                        : `${event.createdAt}Z`,
                    ).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })}
                    {event.reason && ` — ${event.reason}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </CardContent>

      <Dialog open={!!choice} onOpenChange={(open) => !open && stop()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {choice &&
                t(
                  choice.act === 'close' ? 'periodClosing.closeTitle' : 'periodClosing.reopenTitle',
                  {
                    name: choice.period.name,
                  },
                )}
            </DialogTitle>
            <DialogDescription>
              {choice &&
                t(choice.act === 'close' ? 'periodClosing.closeBody' : 'periodClosing.reopenBody')}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="period-reason">
              {t(needsReason ? 'periodClosing.reason' : 'periodClosing.remark')}
            </Label>
            <Textarea
              id="period-reason"
              maxLength={1000}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            {needsReason && !ready && reason !== '' && (
              <p className="text-xs text-destructive">{t('periodClosing.reasonRequired')}</p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={stop}>
              {t('periodClosing.cancel')}
            </Button>
            <Button onClick={confirm} disabled={!ready || pending}>
              {pending && <Spinner />}
              {t('periodClosing.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
