import { useState } from 'react';
import { useParams } from '@tanstack/react-router';
import { History } from 'lucide-react';
import { useTranslation } from '@shared/lib';
import { Badge, Button, Card, CardContent, Spinner } from '@/shared/ui';
import { useDataHistory, type HistoryEntry, type HistoryValues } from '@entities/data-history';

const ACTION_BADGE = { create: 'secondary', update: 'default', delete: 'destructive' } as const;
const FIELD_ORDER = ['score', 'maxScore', 'coefficient', 'comment', 'status', 'reason', 'note'];
const FIGURES = new Set(['score', 'maxScore', 'coefficient']);

/**
 * What became of the grades and attendances of the campus: who, when, and the
 * value before and after (ADR-014). Read only: nothing here can be changed.
 */
export default function DataHistoryPage() {
  const { subSchoolId } = useParams({ strict: false }) as { subSchoolId?: string };
  const { t, locale } = useTranslation();
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, isFetching } = useDataHistory(subSchoolId, page);

  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;
  const when = (iso: string) =>
    new Date(/Z|[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`).toLocaleString(locale, {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  const value = (field: string, raw: string | null | undefined) => {
    if (raw === null || raw === undefined || raw === '') return '—';
    if (field === 'status') return t(`changeRequests.attendance.${raw}`);
    return FIGURES.has(field) ? Number(raw).toLocaleString(locale) : raw;
  };
  const fields = (entry: HistoryEntry): string[] => {
    const keys = new Set<string>([
      ...Object.keys(entry.before ?? {}),
      ...Object.keys(entry.after ?? {}),
    ]);
    return [...keys].sort((a, b) => FIELD_ORDER.indexOf(a) - FIELD_ORDER.indexOf(b));
  };
  const shown = (side: HistoryValues | null, field: string) =>
    side ? value(field, side[field]) : '—';
  const subject = (entry: HistoryEntry) =>
    [
      t(`changeRequests.type.${entry.tableName}`),
      entry.subject.courseName,
      entry.subject.gradeType && t(`changeRequests.gradeType.${entry.subject.gradeType}`),
      entry.subject.periodName,
      entry.subject.date &&
        new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(
          new Date(`${entry.subject.date}T00:00:00Z`),
        ),
    ]
      .filter(Boolean)
      .join(' · ');

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center gap-3">
        <History className="size-5 text-muted-foreground" aria-hidden />
        <h1 className="text-lg font-bold tracking-tight sm:text-xl">{t('dataHistory.title')}</h1>
      </div>
      <p className="text-sm text-muted-foreground">{t('dataHistory.explain')}</p>

      {isLoading && <Spinner />}
      {isError && <p className="text-sm text-destructive">{t('dataHistory.loadFailed')}</p>}
      {data?.data.length === 0 && (
        <p className="text-sm text-muted-foreground">{t('dataHistory.empty')}</p>
      )}

      {data?.data.map((entry) => (
        <Card key={entry.id}>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-start gap-2">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{entry.subject.studentName}</p>
                <p className="text-sm text-muted-foreground">{subject(entry)}</p>
              </div>
              <Badge variant={ACTION_BADGE[entry.action]}>
                {t(`dataHistory.action.${entry.action}`)}
              </Badge>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="py-1.5 pr-3 font-normal" />
                    <th className="py-1.5 pr-3 font-normal">{t('dataHistory.before')}</th>
                    <th className="py-1.5 font-normal">{t('dataHistory.after')}</th>
                  </tr>
                </thead>
                <tbody>
                  {fields(entry).map((field) => (
                    <tr key={field} className="border-b last:border-0">
                      <th scope="row" className="py-1.5 pr-3 text-left font-normal">
                        {t(`changeRequests.field.${field}`)}
                      </th>
                      <td className="py-1.5 pr-3">{shown(entry.before, field)}</td>
                      <td className="py-1.5 font-semibold">{shown(entry.after, field)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <p className="text-xs text-muted-foreground">
              {t('dataHistory.by', {
                name: entry.actorName ?? t('dataHistory.unknown'),
                date: when(entry.createdAt),
              })}
              {entry.actorRole === 'director' && ` — ${t('dataHistory.responsible')}`}
              {entry.approvedByName &&
                ` — ${t('dataHistory.allowedBy', { name: entry.approvedByName })}`}
            </p>
          </CardContent>
        </Card>
      ))}

      {pages > 1 && (
        <div className="flex items-center justify-between">
          <Button
            variant="outline"
            disabled={page <= 1 || isFetching}
            onClick={() => setPage(page - 1)}
          >
            {t('dataHistory.previous')}
          </Button>
          <span className="text-sm text-muted-foreground">
            {page} / {pages}
          </span>
          <Button
            variant="outline"
            disabled={page >= pages || isFetching}
            onClick={() => setPage(page + 1)}
          >
            {t('dataHistory.next')}
          </Button>
        </div>
      )}
    </div>
  );
}
