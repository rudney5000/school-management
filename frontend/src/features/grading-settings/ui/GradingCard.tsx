import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { useTranslation } from '@shared/lib';
import {
  Button,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Spinner,
} from '@/shared/ui';
import {
  useGrading,
  useSaveGrading,
  type GradingScale,
  type GradingScope,
} from '@entities/grading';
import {
  maxOf,
  mentionFor,
  readDraft,
  toDraft,
  withDisplay,
  type ScaleDraft,
} from '@features/grading-settings/model/draft';

/**
 * The grading scale of a school: how its results are computed and which
 * mention they earn. Read by the staff, changed by whoever the server allows.
 */
export function GradingCard({ subSchoolId }: { subSchoolId: string | undefined }) {
  const { t, locale } = useTranslation();
  const { data, isLoading, isError, refetch } = useGrading(subSchoolId);
  const save = useSaveGrading(subSchoolId);

  const [scope, setScope] = useState<GradingScope>('sub_school');
  /** The scale shown for this scope: its own, else the one it inherits. */
  const shown: GradingScale | undefined =
    data && (scope === 'group' ? (data.group ?? data.presets[0]!.scale) : data.effective);
  const [draft, setDraft] = useState<ScaleDraft>();
  const [trial, setTrial] = useState('');

  const saved = shown && JSON.stringify(shown);
  useEffect(() => {
    if (saved) setDraft(toDraft(JSON.parse(saved) as GradingScale));
    // Changing scope drops what was typed, even when both scales are the same.
  }, [saved, scope]);

  if (isLoading) {
    return (
      <div className="py-10 text-center">
        <Spinner />
      </div>
    );
  }
  if (isError || !data || !draft) {
    return (
      <div className="space-y-3 text-sm">
        <p className="text-destructive">{t('grading.loadFailed')}</p>
        <Button size="sm" variant="outline" onClick={() => refetch()}>
          {t('verifyDocument.error.retry')}
        </Button>
      </div>
    );
  }

  const canEdit = scope === 'group' ? data.canEdit.group : data.canEdit.subSchool;
  const own = scope === 'group' ? data.group : data.subSchool;
  const result = readDraft(draft);
  const scale = typeof result === 'string' ? null : result;
  const update = (patch: Partial<ScaleDraft>) => setDraft({ ...draft, ...patch });
  const updateMention = (index: number, patch: Partial<ScaleDraft['mentions'][number]>) =>
    update({ mentions: draft.mentions.map((m, i) => (i === index ? { ...m, ...patch } : m)) });

  const submit = (settings: GradingScale | null) =>
    save.mutate(
      { scope, settings },
      {
        onSuccess: () => toast.success(t('grading.saved')),
        onError: (error) => toast.error(error.message || t('grading.saveFailed')),
      },
    );

  return (
    <section className="space-y-5 rounded-xl bg-card p-5 ring-1 ring-foreground/10">
      <div>
        <h2 className="font-semibold">{t('grading.title')}</h2>
        <p className="text-sm text-muted-foreground">{t(`grading.source.${data.source}`)}</p>
        <p className="text-sm text-muted-foreground">{t('grading.futureOnly')}</p>
      </div>

      {data.canEdit.group && (
        <div className="w-full max-w-xs space-y-1.5">
          <Label>{t('grading.scope.label')}</Label>
          <Select value={scope} onValueChange={(v) => setScope(v as GradingScope)}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="sub_school">{t('grading.scope.sub_school')}</SelectItem>
              <SelectItem value="group">{t('grading.scope.group')}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}

      <fieldset disabled={!canEdit || save.isPending} className="space-y-4">
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted-foreground">{t('grading.startFrom')}</span>
            {data.presets.map((preset) => (
              <Button
                key={preset.key}
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setDraft(toDraft(preset.scale))}
              >
                {t(`grading.presets.${preset.key}`)}
              </Button>
            ))}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1.5 text-sm font-medium">
            {t('grading.display.label')}
            <select
              className="h-9 w-full rounded-md border bg-background px-2 font-normal"
              value={draft.display}
              onChange={(e) =>
                setDraft(withDisplay(draft, e.target.value as GradingScale['display']))
              }
            >
              <option value="percent">{t('grading.display.percent')}</option>
              <option value="out_of_20">{t('grading.display.out_of_20')}</option>
            </select>
          </label>
          <label className="space-y-1.5 text-sm font-medium">
            {t('grading.pass', { max: maxOf(draft.display) })}
            <Input
              inputMode="decimal"
              value={draft.pass}
              onChange={(e) => update({ pass: e.target.value })}
            />
          </label>
        </div>

        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 size-4"
            checked={draft.weighted}
            onChange={(e) => update({ weighted: e.target.checked })}
          />
          <span>
            <span className="font-medium">{t('grading.weighted.label')}</span>
            <span className="block text-muted-foreground">{t('grading.weighted.hint')}</span>
          </span>
        </label>

        <div className="space-y-2">
          <div className="flex gap-2 text-sm font-medium">
            <span className="w-28">
              {t('grading.mentions.from', { max: maxOf(draft.display) })}
            </span>
            <span className="flex-1">{t('grading.mentions.label')}</span>
          </div>
          {draft.mentions.map((mention, index) => (
            <div key={index} className="flex gap-2">
              <Input
                className="w-28"
                inputMode="decimal"
                aria-label={t('grading.mentions.from', { max: maxOf(draft.display) })}
                value={mention.from}
                onChange={(e) => updateMention(index, { from: e.target.value })}
              />
              <Input
                className="flex-1"
                maxLength={60}
                aria-label={t('grading.mentions.label')}
                value={mention.label}
                onChange={(e) => updateMention(index, { label: e.target.value })}
              />
              {canEdit && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  title={t('grading.mentions.remove')}
                  onClick={() => update({ mentions: draft.mentions.filter((_, i) => i !== index) })}
                >
                  <Trash2 className="size-4" />
                  <span className="sr-only">{t('grading.mentions.remove')}</span>
                </Button>
              )}
            </div>
          ))}
          {canEdit && draft.mentions.length < 10 && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => update({ mentions: [...draft.mentions, { from: '', label: '' }] })}
            >
              <Plus className="mr-1.5 size-4" />
              {t('grading.mentions.add')}
            </Button>
          )}
        </div>
      </fieldset>

      <div className="flex flex-wrap items-end gap-3 rounded-lg bg-muted/50 p-3 text-sm">
        <label className="space-y-1.5 font-medium">
          {t('grading.trial.label', { max: maxOf(draft.display) })}
          <Input
            className="w-28 bg-background"
            inputMode="decimal"
            value={trial}
            onChange={(e) => setTrial(e.target.value)}
          />
        </label>
        {scale && trial.trim() !== '' && (
          <span className="pb-2">{mentionFor(scale, trial) ?? t('grading.trial.none')}</span>
        )}
      </div>

      {canEdit && (
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => scale && submit(scale)} disabled={!scale || save.isPending}>
            {save.isPending && <Loader2 className="mr-1.5 size-4 animate-spin" />}
            {t('grading.save')}
          </Button>
          {own && (
            <Button variant="outline" onClick={() => submit(null)} disabled={save.isPending}>
              {t(`grading.reset.${scope}`)}
            </Button>
          )}
          {typeof result === 'string' && (
            <span className="text-sm text-destructive">{t(`grading.problems.${result}`)}</span>
          )}
        </div>
      )}

      {data.history.length > 0 && (
        <div className="space-y-1 text-sm">
          <h3 className="font-medium">{t('grading.history.title')}</h3>
          <ul className="space-y-0.5 text-muted-foreground">
            {data.history.map((change) => (
              <li key={`${change.createdAt}-${change.scope}`}>
                {new Intl.DateTimeFormat(locale, {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                }).format(new Date(change.createdAt))}
                {' · '}
                {t(`grading.scope.${change.scope}`)}
                {' · '}
                {t(change.reset ? 'grading.history.reset' : 'grading.history.changed', {
                  name: change.by || '—',
                })}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
