import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useTranslation } from '@shared/lib';
import { useNavigate, useParams } from '@tanstack/react-router';
import { Alert, AlertDescription, Button, Input, Label, Spinner } from '@/shared/ui';
import { passwordApi, unwrap } from '../api/password.api';

const MIN_LENGTH = 8;

/** Choosing a password with the one-time code a director handed over (ADR-010 D4). */
export function ResetPasswordForm() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { locale = 'fr' } = useParams({ strict: false }) as { locale?: string };
  const [identifier, setIdentifier] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState<string | null>(null);

  const reset = useMutation<void, Error>({
    mutationFn: () =>
      unwrap(passwordApi.resetPassword({ identifier: identifier.trim(), code, password })),
    onMutate: () => setError(null),
    onSuccess: () => {
      toast.success(t('passwordReset.done'));
      void navigate({ to: '/$locale/login', params: { locale } });
    },
    // Said here, on the form, rather than only as a toast that goes away.
    onError: (e) => setError(e.message),
  });

  const mismatch = again !== '' && again !== password;
  const ready =
    identifier.trim() !== '' &&
    code.trim() !== '' &&
    password.length >= MIN_LENGTH &&
    password === again;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (ready) reset.mutate();
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="rp-identifier">{t('passwordReset.yourIdentifier')}</Label>
        <Input
          id="rp-identifier"
          autoComplete="username"
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="rp-code">{t('passwordReset.code')}</Label>
        <Input
          id="rp-code"
          autoComplete="one-time-code"
          className="font-mono tracking-widest"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="K7QM-4XPA"
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="rp-password">{t('password.new')}</Label>
        <Input
          id="rp-password"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <p className="text-xs text-muted-foreground">
          {t('password.minLength', { min: MIN_LENGTH })}
        </p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="rp-again">{t('password.again')}</Label>
        <Input
          id="rp-again"
          type="password"
          autoComplete="new-password"
          value={again}
          onChange={(e) => setAgain(e.target.value)}
          aria-invalid={mismatch}
        />
        {mismatch && <p className="text-xs text-destructive">{t('password.mismatch')}</p>}
      </div>
      <Button type="submit" className="w-full" disabled={!ready || reset.isPending}>
        {reset.isPending && <Spinner />}
        {t('passwordReset.submit')}
      </Button>
    </form>
  );
}
