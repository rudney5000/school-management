import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useTranslation } from '@shared/lib';
import { Button, Spinner } from '@/shared/ui';
import { useAppSelector } from '@shared/store/hooks';
import { SchoolAvatar } from '@features/school/ui/SchoolAvatar';
import {
  subSchoolLogoUrl,
  useRemoveSubSchoolLogo,
  useSetSubSchoolLogo,
  useSubSchool,
} from '@entities/sub-school';

/** What the server takes: it reduces the picture to a small PNG. Bigger than this is refused. */
const ACCEPTED = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_BYTES = 2 * 1024 * 1024;

/**
 * The logo of a campus, set by its director: it replaces the icon of the menu and the initials
 * of the school everywhere. The picture is chosen, looked at, then saved.
 */
export function SchoolLogoCard({ subSchoolId }: { subSchoolId: string }) {
  const { t } = useTranslation();
  const schoolId = useAppSelector((state) => state.auth.schoolId);
  const { data, isLoading } = useSubSchool(subSchoolId, schoolId ?? undefined);
  const send = useSetSubSchoolLogo();
  const remove = useRemoveSubSchoolLogo();
  const input = useRef<HTMLInputElement>(null);

  const [file, setFile] = useState<File>();
  const [error, setError] = useState<string>();
  const [preview, setPreview] = useState<string>();
  useEffect(() => {
    if (!file) return setPreview(undefined);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  if (isLoading || !data) {
    return (
      <div className="py-10 text-center">
        <Spinner />
      </div>
    );
  }

  const saved = subSchoolLogoUrl(data);
  const busy = send.isPending || remove.isPending;

  const choose = (chosen: File | undefined) => {
    setError(undefined);
    if (!chosen) return;
    if (!ACCEPTED.includes(chosen.type)) return setError(t('schoolLogo.wrongType'));
    if (chosen.size > MAX_BYTES) return setError(t('schoolLogo.tooLarge'));
    setFile(chosen);
  };

  const reset = () => {
    setFile(undefined);
    if (input.current) input.current.value = '';
  };

  const save = () =>
    file &&
    send.mutate(
      { id: subSchoolId, picture: file },
      {
        onSuccess: () => {
          toast.success(t('schoolLogo.saved'));
          reset();
        },
        onError: (failure) => toast.error(failure.message || t('schoolLogo.saveFailed')),
      },
    );

  const erase = () =>
    remove.mutate(subSchoolId, {
      onSuccess: () => toast.success(t('schoolLogo.removed')),
      onError: (failure) => toast.error(failure.message || t('schoolLogo.saveFailed')),
    });

  return (
    <section className="space-y-5 rounded-xl bg-card p-5 ring-1 ring-foreground/10">
      <div>
        <h2 className="font-semibold">{t('schoolLogo.title')}</h2>
        <p className="text-sm text-muted-foreground">{t('schoolLogo.description')}</p>
      </div>

      <div className="flex flex-wrap items-center gap-5">
        <div className="flex size-24 items-center justify-center overflow-hidden rounded-xl border border-border bg-white">
          {preview || saved ? (
            <img
              src={preview ?? saved}
              alt={t('schoolLogo.alt', { name: data.name })}
              className="size-full object-contain p-1"
            />
          ) : (
            <SchoolAvatar name={data.name} className="size-14 rounded-xl text-lg" />
          )}
        </div>

        <fieldset disabled={busy} className="space-y-2">
          <input
            ref={input}
            id="school-logo-file"
            type="file"
            accept={ACCEPTED.join(',')}
            className="sr-only"
            onChange={(event) => choose(event.target.files?.[0])}
          />
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => input.current?.click()}>
              {saved || file ? t('schoolLogo.change') : t('schoolLogo.choose')}
            </Button>
            {file && (
              <>
                <Button type="button" onClick={save}>
                  {send.isPending ? t('schoolLogo.saving') : t('schoolLogo.save')}
                </Button>
                <Button type="button" variant="ghost" onClick={reset}>
                  {t('schoolLogo.cancel')}
                </Button>
              </>
            )}
            {!file && data.logoVersion && (
              <Button type="button" variant="outline" onClick={erase}>
                {t('schoolLogo.remove')}
              </Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">{t('schoolLogo.hint')}</p>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </fieldset>
      </div>
    </section>
  );
}
