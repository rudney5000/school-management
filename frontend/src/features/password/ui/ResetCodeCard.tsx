import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Copy, UserCog } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from '@shared/lib';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Spinner,
} from '@/shared/ui';
import { passwordApi, unwrap, type ResetCode } from '../api/password.api';

/**
 * A one-time code for someone of the school who cannot sign in (ADR-010 D4): the
 * director hands it over in person, and the person chooses their own password.
 * The code is shown once, and only here.
 */
export function ResetCodeCard() {
  const { t, locale } = useTranslation();
  const [identifier, setIdentifier] = useState('');
  const [fresh, setFresh] = useState<{ who: string; code: ResetCode } | null>(null);

  const generate = useMutation<ResetCode, Error>({
    mutationFn: () => unwrap(passwordApi.resetCode(identifier.trim())),
    onSuccess: (code) => {
      setFresh({ who: identifier.trim(), code });
      setIdentifier('');
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (identifier.trim()) generate.mutate();
  };

  const copy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success(t('passwordReset.copied'));
    } catch {
      toast.error(t('passwordReset.copyFailed'));
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <UserCog className="size-5 text-muted-foreground" aria-hidden />
          {t('passwordReset.title')}
        </CardTitle>
        <CardDescription>{t('passwordReset.description')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form onSubmit={submit} className="flex max-w-md flex-wrap items-end gap-3">
          <div className="min-w-56 flex-1 space-y-1.5">
            <Label htmlFor="reset-identifier">{t('passwordReset.identifier')}</Label>
            <Input
              id="reset-identifier"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder={t('passwordReset.identifierHint')}
            />
          </div>
          <Button type="submit" disabled={!identifier.trim() || generate.isPending}>
            {generate.isPending && <Spinner />}
            {t('passwordReset.generate')}
          </Button>
        </form>

        {fresh && (
          <div className="rounded-xl border-2 border-dashed border-primary/40 bg-primary/5 p-4">
            <p className="text-sm font-medium">{t('passwordReset.codeFor', { who: fresh.who })}</p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <code className="select-all font-mono text-2xl font-bold tracking-widest">
                {fresh.code.code}
              </code>
              <Button variant="outline" size="sm" onClick={() => copy(fresh.code.code)}>
                <Copy className="mr-1.5 size-4" aria-hidden />
                {t('passwordReset.copy')}
              </Button>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              {t('passwordReset.expires', {
                time: new Date(fresh.code.expiresAt).toLocaleTimeString(locale, {
                  hour: '2-digit',
                  minute: '2-digit',
                }),
              })}
            </p>
            <p className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-400">
              {t('passwordReset.once')}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
