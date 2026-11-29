import { useState } from 'react';
import { CheckCircle2, Server, XCircle } from 'lucide-react';
import { useTranslation } from '@shared/lib';
import { Button, Input, Label, Spinner } from '@/shared/ui';
import { canChooseServer, chosenSchoolServer, switchServer } from '@shared/config/server';
import { normalizeServerAddress, probeServer, type ServerProbe } from '@shared/lib/server-address';

type Target = 'cloud' | 'school';

/**
 * Which server this workstation uses: EcoLinga online, or the school's own
 * server on the local network (ADR-013 D5). Desktop app only. A school server
 * is saved only once it answered as EcoLinga; changing signs out and restarts.
 */
export function ServerSwitcher() {
  const { t } = useTranslation();
  const current = chosenSchoolServer();
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<Target>(current ? 'school' : 'cloud');
  const [address, setAddress] = useState(current ?? '');
  const [probe, setProbe] = useState<{ origin: string; result: ServerProbe } | null>(null);
  const [testing, setTesting] = useState(false);

  if (!canChooseServer()) return null;

  const origin = normalizeServerAddress(address);
  const testedOk = !!origin && probe?.origin === origin && probe.result.ok;
  const unchanged = target === 'cloud' ? !current : origin === current;
  const canSave = !unchanged && (target === 'cloud' || testedOk);

  const test = async () => {
    if (!origin) return;
    setTesting(true);
    setProbe({ origin, result: await probeServer(origin) });
    setTesting(false);
  };

  if (!open) {
    return (
      <div className="mt-6 flex items-center justify-between gap-2 text-xs text-gray-500">
        <span className="flex min-w-0 items-center gap-1.5">
          <Server className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="truncate">
            {t('serverMode.current')}: {current ?? t('serverMode.cloud')}
          </span>
        </span>
        <Button
          variant="link"
          size="sm"
          className="h-auto p-0 text-xs"
          onClick={() => setOpen(true)}
        >
          {t('serverMode.change')}
        </Button>
      </div>
    );
  }

  const result = probe?.origin === origin ? probe?.result : undefined;
  // On the server's own PC, show the addresses the other workstations enter.
  const others = result?.ok && result.mode === 'school' ? result.addresses : [];

  return (
    <div className="mt-6 space-y-4 rounded-xl border border-gray-200 p-4">
      <div className="grid grid-cols-2 gap-2">
        {(['cloud', 'school'] as const).map((choice) => (
          <Button
            key={choice}
            type="button"
            variant={target === choice ? 'default' : 'outline'}
            size="sm"
            onClick={() => setTarget(choice)}
          >
            {t(choice === 'cloud' ? 'serverMode.cloud' : 'serverMode.school')}
          </Button>
        ))}
      </div>

      {target === 'school' && (
        <div className="space-y-2">
          <Label htmlFor="server-address">{t('serverMode.addressLabel')}</Label>
          <div className="flex gap-2">
            <Input
              id="server-address"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="192.168.1.10:3000"
              inputMode="url"
              autoComplete="off"
            />
            <Button type="button" variant="outline" onClick={test} disabled={!origin || testing}>
              {testing ? <Spinner /> : t('serverMode.test')}
            </Button>
          </div>
          {address && !origin && (
            <p className="text-xs text-red-600">{t('serverMode.invalidAddress')}</p>
          )}
          {result && (
            <p
              className={`flex items-center gap-1.5 text-xs ${result.ok ? 'text-green-700' : 'text-red-600'}`}
            >
              {result.ok ? (
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
              ) : (
                <XCircle className="h-3.5 w-3.5" aria-hidden />
              )}
              {result.ok
                ? t('serverMode.found')
                : t(
                    result.reason === 'unreachable'
                      ? 'serverMode.unreachable'
                      : 'serverMode.notEcolinga',
                  )}
            </p>
          )}
          {others.length > 0 && (
            <div className="rounded-lg bg-gray-50 p-3 text-xs text-gray-600">
              <p className="mb-1 font-medium">{t('serverMode.othersConnectTo')}</p>
              {others.map((a) => (
                <p key={a} className="font-mono">
                  {a}
                </p>
              ))}
            </div>
          )}
        </div>
      )}

      <p className="text-xs text-gray-500">{t('serverMode.signsOut')}</p>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
          {t('serverMode.cancel')}
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={!canSave}
          onClick={() => switchServer(target === 'cloud' ? null : origin)}
        >
          {t('serverMode.use')}
        </Button>
      </div>
    </div>
  );
}
