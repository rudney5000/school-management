import { useState } from 'react';
import { Copy, KeyRound, Server, ShieldOff } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from '@shared/lib';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Spinner,
} from '@/shared/ui';
import {
  type ActivationCode,
  useGenerateActivationCode,
  useRevokeSchoolServer,
  useSchoolServer,
} from '@entities/school-server';

const formatDate = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** A report older than this may no longer be true: the server may have lost the cloud since. */
const STALE_REPORT_MS = 15 * 60_000;

/**
 * A campus's own server (ADR-013 D4): its state, a one-time activation code to
 * set one up, and revoking it when the PC is stolen or replaced.
 */
export function SchoolServerCard({ subSchoolId }: { subSchoolId?: string }) {
  const { t } = useTranslation();
  const { data, isLoading } = useSchoolServer(subSchoolId);
  const generate = useGenerateActivationCode(subSchoolId);
  const revoke = useRevokeSchoolServer(subSchoolId);
  // Shown once: kept only while this page is open.
  const [freshCode, setFreshCode] = useState<ActivationCode | null>(null);
  const [confirmRevoke, setConfirmRevoke] = useState(false);

  const onGenerate = () =>
    generate.mutate(undefined, {
      onSuccess: (code) => setFreshCode(code),
      onError: (error) => toast.error(error.message),
    });

  const onRevoke = () =>
    revoke.mutate(undefined, {
      onSuccess: () => {
        setConfirmRevoke(false);
        toast.success(t('schoolServer.revoked'));
      },
      onError: (error) => toast.error(error.message),
    });

  const copy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success(t('schoolServer.copied'));
    } catch {
      toast.error(t('schoolServer.copyFailed'));
    }
  };

  const server = data?.server;
  const status = data?.status ?? 'none';
  const backlog = server && !server.revokedAt ? server.backlog : null;
  const reportIsStale =
    !!backlog && Date.now() - new Date(backlog.reportedAt).getTime() > STALE_REPORT_MS;
  const tableLabel = (table: string) => {
    const key = `schoolServer.tables.${table}`;
    const label = t(key);
    return label === key ? table : label;
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Server className="size-5 text-muted-foreground" aria-hidden />
          {t('schoolServer.title')}
          {data && (
            <Badge variant={status === 'active' ? 'default' : 'outline'} className="ml-auto">
              {t(`schoolServer.status.${status}`)}
            </Badge>
          )}
        </CardTitle>
        <CardDescription>{t('schoolServer.description')}</CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        {isLoading && <Spinner />}

        {server && (
          <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground">{t('schoolServer.machine')}</dt>
              <dd>{server.machineName ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{t('schoolServer.version')}</dt>
              <dd>{server.version ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{t('schoolServer.activatedAt')}</dt>
              <dd>{formatDate(server.activatedAt)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">
                {t(server.revokedAt ? 'schoolServer.revokedAt' : 'schoolServer.lastSeenAt')}
              </dt>
              <dd>
                {server.revokedAt
                  ? formatDate(server.revokedAt)
                  : server.lastSeenAt
                    ? formatDate(server.lastSeenAt)
                    : '—'}
              </dd>
            </div>
          </dl>
        )}

        {server && !server.revokedAt && (
          <div className="rounded-lg border bg-muted/30 p-3 text-sm" data-testid="server-backlog">
            <p className="text-muted-foreground">{t('schoolServer.backlog.title')}</p>
            {!backlog ? (
              <p className="mt-1">{t('schoolServer.backlog.unknown')}</p>
            ) : (
              <>
                <p className="mt-1 font-medium">
                  {backlog.pending === 0
                    ? t('schoolServer.backlog.none')
                    : t('schoolServer.backlog.count', { count: backlog.pending })}
                  {backlog.pending > 0 && backlog.oldestAt && (
                    <span className="ml-2 font-normal text-muted-foreground">
                      {t('schoolServer.backlog.oldest', { date: formatDate(backlog.oldestAt) })}
                    </span>
                  )}
                </p>
                {backlog.pending > 0 && (
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {Object.entries(backlog.byTable)
                      .sort((a, b) => b[1] - a[1])
                      .map(([table, count]) => (
                        <li key={table}>
                          <Badge variant="outline">
                            {tableLabel(table)} · {count}
                          </Badge>
                        </li>
                      ))}
                  </ul>
                )}
                <p className="mt-2 text-xs text-muted-foreground">
                  {t('schoolServer.backlog.reportedAt', { date: formatDate(backlog.reportedAt) })}
                </p>
                {reportIsStale && (
                  <p className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-400">
                    {t('schoolServer.backlog.stale')}
                  </p>
                )}
              </>
            )}
          </div>
        )}

        {freshCode && (
          <div className="rounded-xl border-2 border-dashed border-primary/40 bg-primary/5 p-4">
            <p className="text-sm font-medium">{t('schoolServer.codeTitle')}</p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <code className="select-all font-mono text-2xl font-bold tracking-widest">
                {freshCode.code}
              </code>
              <Button variant="outline" size="sm" onClick={() => copy(freshCode.code)}>
                <Copy className="mr-1.5 size-4" aria-hidden />
                {t('schoolServer.copy')}
              </Button>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              {t('schoolServer.codeExpires', { date: formatDate(freshCode.expiresAt) })}
            </p>
            <p className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-400">
              {t('schoolServer.codeOnce')}
            </p>
          </div>
        )}

        {!freshCode && data?.pendingCode && (
          <p className="text-sm text-muted-foreground">
            {t('schoolServer.pending', { date: formatDate(data.pendingCode.expiresAt) })}
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          <Button onClick={onGenerate} disabled={generate.isPending}>
            {generate.isPending ? <Spinner /> : <KeyRound className="mr-1.5 size-4" aria-hidden />}
            {t(status === 'active' ? 'schoolServer.generateReplacement' : 'schoolServer.generate')}
          </Button>
          {status === 'active' && (
            <Button variant="outline" onClick={() => setConfirmRevoke(true)}>
              <ShieldOff className="mr-1.5 size-4" aria-hidden />
              {t('schoolServer.revoke')}
            </Button>
          )}
        </div>
        {(data?.pendingCode || status === 'active') && (
          <p className="text-xs text-muted-foreground">
            {t(status === 'active' ? 'schoolServer.replaceNote' : 'schoolServer.newCancelsOld')}
          </p>
        )}
      </CardContent>

      <AlertDialog open={confirmRevoke} onOpenChange={setConfirmRevoke}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('schoolServer.revokeTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('schoolServer.revokeBody')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('schoolServer.cancel')}</AlertDialogCancel>
            <Button variant="destructive" onClick={onRevoke} disabled={revoke.isPending}>
              {revoke.isPending && <Spinner />}
              {t('schoolServer.revoke')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
