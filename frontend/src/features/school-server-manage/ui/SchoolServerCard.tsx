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
