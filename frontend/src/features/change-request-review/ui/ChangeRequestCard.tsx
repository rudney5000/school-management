import { useTranslation } from '@shared/lib';
import { Badge, Button, Card, CardContent } from '@/shared/ui';
import { useChangeWording, type ChangeRequest } from '@entities/change-request';

export type Decision = 'apply' | 'reject';

/** The order fields read in: the database keeps them in its own. */
const FIELD_ORDER = ['score', 'maxScore', 'coefficient', 'comment', 'status', 'reason', 'note'];

const BADGE = {
  conflict: 'destructive',
  pending: 'secondary',
  applied: 'default',
  rejected: 'outline',
} as const;

/**
 * One request. In conflict, the three values side by side: when it was asked,
 * at the school now, and requested (ADR-012 point 6).
 */
export function ChangeRequestCard({
  request,
  canDecide,
  onDecide,
}: {
  request: ChangeRequest;
  /** The director, on the school's server. */
  canDecide: boolean;
  onDecide: (decision: Decision) => void;
}) {
  const { t, locale } = useTranslation();
  const wording = useChangeWording();
  const conflict = request.status === 'conflict';
  // Waits for the director: in conflict, or untouched but not asked by a director.
  const waiting = conflict || request.status === 'pending';
  const removed = conflict && !request.current;
  const when = (iso: string) =>
    new Date(iso).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <Card className={conflict ? 'ring-destructive/40' : undefined}>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="font-medium">{request.subject.studentName}</p>
            <p className="text-sm text-muted-foreground">
              {wording.subject(request.tableName, request.subject)}
            </p>
          </div>
          <Badge variant={BADGE[request.status]}>
            {t(`changeRequests.badge.${request.status}`)}
          </Badge>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th className="py-1.5 pr-3 font-normal" />
                <th className="py-1.5 pr-3 font-normal">{t('changeRequests.column.before')}</th>
                {conflict && (
                  <th className="py-1.5 pr-3 font-normal">{t('changeRequests.column.current')}</th>
                )}
                <th className="py-1.5 font-normal">{t('changeRequests.column.asked')}</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(request.changes)
                .sort(([a], [b]) => FIELD_ORDER.indexOf(a) - FIELD_ORDER.indexOf(b))
                .map(([field, change]) => (
                  <tr key={field} className="border-b last:border-0">
                    <th scope="row" className="py-1.5 pr-3 text-left font-normal">
                      {wording.field(field)}
                    </th>
                    <td className="py-1.5 pr-3">{wording.value(field, change.from)}</td>
                    {conflict && (
                      <td className="py-1.5 pr-3 font-medium">
                        {request.current
                          ? wording.value(field, request.current.values[field] ?? null)
                          : '—'}
                      </td>
                    )}
                    <td className="py-1.5 font-semibold">{wording.value(field, change.to)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>

        <p className="text-sm">{request.reason}</p>
        <p className="text-xs text-muted-foreground">
          {t('changeRequests.askedBy', {
            name: request.requestedByName,
            date: when(request.createdAt),
          })}
        </p>
        {request.decidedAt && (
          <p className="text-xs text-muted-foreground">
            {request.decidedByName
              ? t('changeRequests.decidedBy', {
                  name: request.decidedByName,
                  date: when(request.decidedAt),
                })
              : t('changeRequests.appliedAlone', { date: when(request.decidedAt) })}
            {request.decisionNote && ` — ${request.decisionNote}`}
          </p>
        )}
        {removed && <p className="text-sm text-destructive">{t('changeRequests.removed')}</p>}
        {waiting && !canDecide && (
          <p className="text-sm text-muted-foreground">{t('changeRequests.awaitingDirector')}</p>
        )}

        {waiting && canDecide && (
          <div className="flex flex-wrap gap-2">
            {!removed && (
              <Button size="sm" onClick={() => onDecide('apply')}>
                {t('changeRequests.decide.apply')}
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => onDecide('reject')}>
              {t('changeRequests.decide.reject')}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
