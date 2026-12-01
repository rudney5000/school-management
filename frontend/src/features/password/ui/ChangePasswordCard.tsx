import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { KeyRound } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from '@shared/lib';
import { baseApi } from '@shared/api/instance';
import { useAppDispatch } from '@shared/store/hooks';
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
import { credentialsFromTokens } from '@features/auth/model/credentials';
import { setCredentials } from '@features/auth/store/auth-slice';
import type { AuthTokensDto } from '@features/auth/model/dto/AuthTokensDto';
import { passwordApi, unwrap } from '../api/password.api';

const MIN_LENGTH = 8;

/**
 * The signed-in person's own password. Their other sessions end; this one goes on
 * with the tokens the server sends back.
 */
export function ChangePasswordCard() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');

  const change = useMutation<AuthTokensDto, Error>({
    mutationFn: () => unwrap(passwordApi.change(current, next)),
    onSuccess: (tokens) => {
      baseApi.saveToken(tokens.accessToken);
      localStorage.setItem('refreshToken', tokens.refreshToken);
      dispatch(setCredentials(credentialsFromTokens(tokens)));
      setCurrent('');
      setNext('');
      setAgain('');
      toast.success(t('password.changed'));
    },
  });

  const mismatch = again !== '' && again !== next;
  const ready = current !== '' && next.length >= MIN_LENGTH && next === again;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (ready) change.mutate();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <KeyRound className="size-5 text-muted-foreground" aria-hidden />
          {t('password.title')}
        </CardTitle>
        <CardDescription>{t('password.description')}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="max-w-sm space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="current-password">{t('password.current')}</Label>
            <Input
              id="current-password"
              type="password"
              autoComplete="current-password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="new-password">{t('password.new')}</Label>
            <Input
              id="new-password"
              type="password"
              autoComplete="new-password"
              value={next}
              onChange={(e) => setNext(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              {t('password.minLength', { min: MIN_LENGTH })}
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="again-password">{t('password.again')}</Label>
            <Input
              id="again-password"
              type="password"
              autoComplete="new-password"
              value={again}
              onChange={(e) => setAgain(e.target.value)}
              aria-invalid={mismatch}
            />
            {mismatch && <p className="text-xs text-destructive">{t('password.mismatch')}</p>}
          </div>
          <Button type="submit" disabled={!ready || change.isPending}>
            {change.isPending && <Spinner />}
            {t('password.change')}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
