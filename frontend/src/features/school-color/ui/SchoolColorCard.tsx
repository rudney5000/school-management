import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useTheme } from 'next-themes';
import { useTranslation, brandVariables, deriveBrand, isAdjusted, normalizeHex } from '@shared/lib';
import { Button, Input, Label, Spinner } from '@/shared/ui';
import { useAppSelector } from '@shared/store/hooks';
import { useSetSubSchoolTheme, useSubSchool } from '@entities/sub-school';

/** The platform's default blue: what a school with no colour of its own shows. */
const DEFAULT_COLOR = '#1755ec';

/** A few colours to start from, for whoever does not know a colour code. */
const SUGGESTED = [
  '#1755ec',
  '#0b6e4f',
  '#0f766e',
  '#6d28d9',
  '#c1121f',
  '#ea580c',
  '#b45309',
  '#0f172a',
];

/**
 * The colour of a campus: its director picks it, and the sidebar, the buttons and the accents of
 * every account of the campus take it. The interface keeps it readable by itself.
 */
export function SchoolColorCard({ subSchoolId }: { subSchoolId: string }) {
  const { t } = useTranslation();
  const schoolId = useAppSelector((state) => state.auth.schoolId);
  const { resolvedTheme } = useTheme();
  const mode = resolvedTheme === 'dark' ? 'dark' : 'light';
  const { data, isLoading } = useSubSchool(subSchoolId, schoolId ?? undefined);
  const save = useSetSubSchoolTheme();

  const saved = data?.themeColor ?? null;
  const [text, setText] = useState(DEFAULT_COLOR);
  useEffect(() => setText(saved ?? DEFAULT_COLOR), [saved]);

  if (isLoading || !data) {
    return (
      <div className="py-10 text-center">
        <Spinner />
      </div>
    );
  }

  const color = normalizeHex(text);
  const changed = color !== null && color !== (saved ?? DEFAULT_COLOR);

  const submit = (next: string | null, done: string) =>
    save.mutate(
      { id: subSchoolId, color: next },
      {
        onSuccess: () => toast.success(t(done)),
        onError: (error) => toast.error(error.message || t('schoolColor.saveFailed')),
      },
    );

  return (
    <section className="space-y-5 rounded-xl bg-card p-5 ring-1 ring-foreground/10">
      <div>
        <h2 className="font-semibold">{t('schoolColor.title')}</h2>
        <p className="text-sm text-muted-foreground">{t('schoolColor.description')}</p>
      </div>

      <fieldset disabled={save.isPending} className="space-y-4">
        <div className="space-y-2">
          <Label>{t('schoolColor.suggested')}</Label>
          <div className="flex flex-wrap gap-2">
            {SUGGESTED.map((hex) => (
              <button
                key={hex}
                type="button"
                aria-label={hex}
                aria-pressed={color === hex}
                onClick={() => setText(hex)}
                className="size-8 rounded-full ring-offset-2 ring-offset-card transition focus-visible:ring-2 focus-visible:ring-ring aria-pressed:ring-2 aria-pressed:ring-foreground"
                style={{ background: hex }}
              />
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="school-color-picker">{t('schoolColor.custom')}</Label>
            <input
              id="school-color-picker"
              type="color"
              value={color ?? DEFAULT_COLOR}
              onChange={(event) => setText(event.target.value)}
              className="h-9 w-14 cursor-pointer rounded-md border border-input bg-transparent p-1"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="school-color-hex">{t('schoolColor.code')}</Label>
            <Input
              id="school-color-hex"
              value={text}
              onChange={(event) => setText(event.target.value)}
              maxLength={7}
              spellCheck={false}
              aria-invalid={color === null}
              className="w-32 font-mono"
            />
          </div>
        </div>
        {color === null && <p className="text-sm text-destructive">{t('schoolColor.invalid')}</p>}

        {color && (
          <div className="space-y-2">
            <Label>{t('schoolColor.preview')}</Label>
            <div
              style={brandVariables(deriveBrand(color, mode)) as React.CSSProperties}
              className="flex overflow-hidden rounded-lg border border-border bg-background"
            >
              <div className="flex w-28 shrink-0 flex-col gap-2 bg-gradient-to-b from-brand to-brand-end p-3 text-brand-foreground">
                <span className="text-xs font-bold">{data.name}</span>
                <span className="h-1.5 w-full rounded-full bg-brand-foreground/30" />
                <span className="h-1.5 w-2/3 rounded-full bg-brand-foreground/20" />
              </div>
              <div className="flex flex-wrap items-center gap-3 p-4">
                <span className="rounded-md bg-brand px-3 py-1.5 text-xs font-medium text-brand-foreground hover:bg-brand-hover">
                  {t('schoolColor.previewButton')}
                </span>
                <span className="rounded-full bg-brand/10 px-2.5 py-1 text-xs font-medium text-brand-ink">
                  {t('schoolColor.previewBadge')}
                </span>
                <span className="text-xs font-medium text-brand-ink underline">
                  {t('schoolColor.previewLink')}
                </span>
              </div>
            </div>
            {isAdjusted(color, 'light') && (
              <p className="text-sm text-muted-foreground">{t('schoolColor.adjusted')}</p>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            disabled={!changed}
            onClick={() => color && submit(color, 'schoolColor.saved')}
          >
            {save.isPending ? t('schoolColor.saving') : t('schoolColor.save')}
          </Button>
          {saved && (
            <Button
              type="button"
              variant="outline"
              onClick={() => submit(null, 'schoolColor.resetDone')}
            >
              {t('schoolColor.reset')}
            </Button>
          )}
        </div>
      </fieldset>
    </section>
  );
}
